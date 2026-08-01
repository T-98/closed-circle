-- ============================================================
-- Settlement integrity — closing the doors the score can walk out of.
--
-- 20260804000000 moved realness onto a single write path
-- (settle_pledges) and gated it on the deadline. That made the ARITHMETIC
-- correct. It did not make the score TAMPER-PROOF, and an adversarial
-- pass over the result found three ways to write it by hand. All three
-- are reachable with nothing but an anon key and curl, because
-- PostgREST will happily PATCH any column a role has been granted.
--
--  1. `profiles_update` (init.sql:137) is `for update using (id =
--     auth.uid())` with NO with-check and no column scope, and
--     `profiles.realness` is a column on that table. So:
--         PATCH /rest/v1/profiles?id=eq.<me>  {"realness": 99999}
--     ...just works. The entire scoreboard was client-writable, which
--     predates this feature and outranks it: deadline-gated realness is
--     theatre if the number can be typed in directly.
--
--  2. `guard_pledge_proof` freezes body/kind/deadline/author_id, but was
--     written before `settled_at` existed and therefore does not freeze
--     it. `posts_update` is likewise column-unscoped. So an author can
--     PATCH settled_at back to null on their own concluded pledge, and
--     the next settle_pledges() sweep re-applies the same verdict sum.
--     Repeatable, once per sweep, for as long as they care to.
--
--  3. `apply_verdict` refuses a verdict once `settled_at` is set — but
--     settlement is LAZY (it happens on the next feed load). Between the
--     deadline passing and someone loading a feed, the verdict book was
--     still open. On a quiet room that window is unbounded, and a verdict
--     landing in it counts in full.
--
-- The fix is the same shape in all three cases: the database decides, and
-- the client is not granted the columns that decide. Realness is earned,
-- not set.
--
-- Idempotent throughout; safe to re-run on any state of the DB.
-- ============================================================

-- ---------- 0. the settlement escape hatch ----------
-- settle_pledges() and claim_seat() have to write the very columns the
-- guards below forbid. They are SECURITY DEFINER, but a BEFORE UPDATE
-- trigger fires no matter who the definer is, so being definer is not
-- enough on its own. They announce themselves with a transaction-local
-- GUC instead; `set_config(..., true)` is scoped to the transaction and
-- cannot leak into the next statement, let alone the next session.
create or replace function public.is_settling()
returns boolean language sql stable as $$
  select coalesce(current_setting('closed_circle.settling', true), 'off') = 'on';
$$;

-- ---------- 1. realness is earned, not set ----------
create or replace function public.guard_profile_write()
returns trigger language plpgsql as $$
begin
  if new.realness is distinct from old.realness and not public.is_settling() then
    raise exception 'realness is earned, not set';
  end if;
  -- Seats are handed out by claim_seat (lowest free seat) and are unique.
  -- Letting a member choose their own would let them squat a low number.
  if new.seat_no is distinct from old.seat_no and not public.is_settling() then
    raise exception 'seats are assigned, not chosen';
  end if;
  if new.id is distinct from old.id then
    raise exception 'you cannot become someone else';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_profile_write on public.profiles;
create trigger trg_guard_profile_write before update on public.profiles
  for each row execute function public.guard_profile_write();

-- Belt as well as braces: even with the trigger, don't hand the role the
-- columns. A member edits their own presentation and nothing else.
revoke update on public.profiles from authenticated;
grant update (handle, name, headline, bio, avatar_url, cover_url)
  on public.profiles to authenticated;

-- ---------- 2. the settlement record is not the author's to edit ----------
-- Adds settled_at / settled_delta / lapsed to the immutable core. The
-- proof rules are unchanged from 20260727/20260728 and are restated here
-- in full because `create or replace` replaces the whole body.
create or replace function public.guard_pledge_proof()
returns trigger language plpgsql as $$
begin
  -- immutable core: body, kind, deadline never change after posting
  if new.body is distinct from old.body or new.kind is distinct from old.kind
     or new.deadline is distinct from old.deadline or new.author_id is distinct from old.author_id then
    raise exception 'posts are immutable; only proof may be added';
  end if;

  -- the conclusion is the database's to write, not the author's
  if not public.is_settling() then
    if new.settled_at is distinct from old.settled_at
       or new.settled_delta is distinct from old.settled_delta
       or new.lapsed is distinct from old.lapsed then
      raise exception 'the settlement is the record; it is not yours to edit';
    end if;
  end if;

  -- proof only on pledges, only once through this path, only before the deadline.
  -- (The proof LOG is appended via add_proof_entry, which sets proof_at exactly
  -- once, on the first entry, while it is still null.)
  if new.proof_at is distinct from old.proof_at then
    if old.kind <> 'pledge' then raise exception 'proof belongs to pledges'; end if;
    if old.proof_at is not null then raise exception 'proof already delivered'; end if;
    if old.deadline < now() then raise exception 'pledge expired; the drain stands'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_pledge_proof on public.posts;
create trigger trg_guard_pledge_proof before update on public.posts
  for each row execute function public.guard_pledge_proof();

-- Column scope on posts, matching what init.sql's comment always claimed:
-- "authors may update ONLY the proof fields of their own open pledges".
-- Note the client no longer needs even these — proof goes through
-- add_proof_entry() — but granting exactly the proof columns keeps the
-- old path working without exposing the settlement columns.
revoke update on public.posts from authenticated;
grant update (proof_body, proof_image_url, proof_at) on public.posts to authenticated;

-- ...and on INSERT, so a pledge cannot be born already concluded. Without
-- this a member can POST a pledge with settled_at and settled_delta
-- pre-filled, or with proof_at already set, and skip the whole mechanism.
revoke insert on public.posts from authenticated;
grant insert (author_id, body, image_url, kind, deadline) on public.posts to authenticated;

-- ---------- 3. the deadline closes the verdict book, not the sweep ----------
-- Gate on the deadline itself so the lazy-settlement window cannot be used.
create or replace function public.apply_verdict()
returns trigger language plpgsql security definer set search_path = public as $$
declare pl record;
begin
  if tg_op = 'INSERT' then
    select author_id, proof_at, deadline, settled_at into pl from posts where id = new.post_id;
    if pl.author_id = new.user_id then raise exception 'you cannot verify your own pledge'; end if;
    if pl.proof_at is null then raise exception 'no proof to judge yet'; end if;
    -- the clock, not the sweep, is what closes the book
    if pl.settled_at is not null or (pl.deadline is not null and pl.deadline <= now()) then
      raise exception 'this pledge has concluded; the verdict book is closed';
    end if;
    -- Deliberately no realness write. Verdicts are a tally until the
    -- pledge settles; settle_pledges() is the only thing that scores.
    return new;

  elsif tg_op = 'DELETE' then
    -- Cascades (delete_account, post deletion) must not be blocked by a
    -- closed book — the row is going away with its parent, not being
    -- withdrawn by its author.
    if pg_trigger_depth() > 1 then return old; end if;
    select deadline, settled_at into pl from posts where id = old.post_id;
    if pl.settled_at is not null or (pl.deadline is not null and pl.deadline <= now()) then
      raise exception 'this pledge has concluded; the verdict book is closed';
    end if;
    -- Nothing was ever applied, so there is nothing to reverse.
    return old;
  end if;
  return null;
end;
$$;
drop trigger if exists trg_apply_verdict on public.pledge_verdicts;
create trigger trg_apply_verdict after insert or delete on public.pledge_verdicts
  for each row execute function public.apply_verdict();

-- ---------- 4. teach the writers to announce themselves ----------
-- settle_pledges keeps the body it got in 20260804000000 and only gains
-- the GUC so the two guards above let its writes through.
create or replace function public.settle_pledges()
returns int language plpgsql security definer set search_path = public as $$
declare n_lapsed int := 0; n_concluded int := 0;
begin
  perform set_config('closed_circle.settling', 'on', true);

  create temp table if not exists _lapsed (id uuid, author_id uuid) on commit drop;
  delete from _lapsed;

  -- (a) the drain: overdue, nothing shown. A lapse is also a conclusion.
  with lapsing as (
    update posts set lapsed = true, settled_at = now(), settled_delta = -5
    where kind = 'pledge' and proof_at is null and lapsed = false and deadline < now()
    returning id, author_id
  )
  insert into _lapsed select id, author_id from lapsing;
  select count(*) into n_lapsed from _lapsed;

  update profiles p set realness = p.realness - 5 * sub.cnt
  from (select author_id, count(*) as cnt from _lapsed group by author_id) sub
  where p.id = sub.author_id;

  perform notify(l.author_id, l.author_id, 'lapse', l.id) from _lapsed l;
  perform notify(c.user_id, l.author_id, 'proof', l.id, 'lapsed')
  from _lapsed l join pledge_checks c on c.post_id = l.id;

  -- (b) the conclusion: overdue, proof shown. Sum the tally, apply once.
  create temp table if not exists _concluded (id uuid, author_id uuid, delta int) on commit drop;
  delete from _concluded;

  with concluding as (
    update posts p set settled_at = now(),
      settled_delta = coalesce((select sum(v.value) from pledge_verdicts v where v.post_id = p.id), 0)
    where p.kind = 'pledge' and p.proof_at is not null and p.settled_at is null
      and p.deadline < now()
    returning p.id, p.author_id, p.settled_delta
  )
  insert into _concluded select id, author_id, settled_delta from concluding;
  select count(*) into n_concluded from _concluded;

  update profiles pr set realness = pr.realness + sub.total
  from (select author_id, sum(delta) as total from _concluded group by author_id) sub
  where pr.id = sub.author_id;

  -- notify() refuses self-notification unless the kind is whitelisted, so
  -- 'settled' is inserted directly — it is always news for the author.
  insert into notifications (user_id, actor_id, kind, post_id, meta)
  select c.author_id, c.author_id, 'settled', c.id, c.delta::text from _concluded c;

  return n_lapsed + n_concluded;
end;
$$;

-- claim_seat writes seat_no, which guard_profile_write now refuses from a
-- plain client. Re-declare it with the announcement; body otherwise
-- identical to 20260803000000_leave_the_circle.sql.
create or replace function public.claim_seat(invite_code text, wanted_handle text, wanted_name text)
returns int language plpgsql security definer
set search_path = public, extensions, pg_catalog
as $$
declare
  uid uuid := auth.uid();
  seat int;
  final_handle text := wanted_handle;
  norm text := upper(btrim(invite_code));
  inv record;
  spent_by text;
begin
  if uid is null then raise exception 'not signed in'; end if;

  perform set_config('closed_circle.settling', 'on', true);
  perform pg_advisory_xact_lock(hashtext('closed-circle-seats'));

  if exists (select 1 from profiles where id = uid and seat_no is not null) then
    return (select seat_no from profiles where id = uid);
  end if;

  select * into inv from invites where upper(code) = norm;

  if inv is null then
    raise exception 'that code is not in the record. check for a typo, or ask whoever vouched for you to resend it.';
  end if;

  if inv.used_at is not null then
    select p.name into spent_by from profiles p where p.id = inv.used_by;
    raise exception 'that invite was already spent%. one code, one seat, once — ask for a fresh one.',
      case when spent_by is null then '' else ' by ' || spent_by end;
  end if;

  select min(s) into seat
  from generate_series(1, 500) s
  where not exists (select 1 from profiles p where p.seat_no = s);

  if seat is null then raise exception 'all 500 seats are taken. the door is closed.'; end if;

  if exists (select 1 from profiles where handle = final_handle) then
    final_handle := final_handle || '-' || seat::text;
  end if;

  insert into profiles (id, handle, name, seat_no)
  values (uid, final_handle, wanted_name, seat)
  on conflict (id) do update set handle = excluded.handle, name = excluded.name, seat_no = excluded.seat_no;

  update invites set used_by = uid, used_at = now() where upper(code) = norm;

  return seat;
end;
$$;

notify pgrst, 'reload schema';
