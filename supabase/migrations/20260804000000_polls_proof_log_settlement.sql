-- ============================================================
-- Polls, a proof LOG, and a deadline that actually decides things.
--
-- Three changes, one migration, because they touch the same rows.
-- Idempotent throughout — safe to re-run on any state of the DB.
--
-- 1. THE BUG (the reason this migration exists).
--    apply_verdict() moved the author's realness the instant a single
--    verdict row landed. A pledge is not over when someone has an
--    opinion about it; it is over when the clock stops. So a pledge to
--    ship every day for two weeks was scored — and read as CONCLUDED —
--    on day one, off one person's thumb. From here, verdicts cast while
--    the clock runs are recorded and shown as a running tally and move
--    ZERO realness. The score moves at the deadline, in settle_pledges(),
--    and nowhere else. posts.settled_at is the record of that moment;
--    posts.settled_delta is what it cost or paid.
--
-- 2. Proof becomes a log, not a receipt. A pledge held exactly one
--    proof, inline on the posts row, and guard_pledge_proof() hard-
--    refused a second one. "Upload proof every day" cannot live in one
--    column. public.pledge_proofs is append-only, many images per day,
--    each row stamped SERVER-SIDE with which day of the pledge window it
--    landed on. Legacy inline proof is back-filled in, so pledges that
--    already exist keep their receipts and gain a Day 1.
--
-- 3. Polls. A third post kind: a question, 2–6 options, an optional
--    close time, one vote per member, changeable while the poll is live.
--    create_poll() is the only door to poll_options, the way claim_seat
--    is the only door to invites.
--
-- Nothing here rewrites history. The one-shot score correction in §1 is
-- guarded on the columns not existing yet, so it can only ever run once.
-- ============================================================


-- ============================================================
-- 1. FEATURE C — the deadline is what concludes a pledge
-- ============================================================

-- The columns, plus a ONE-SHOT correction of the scores the old rules
-- already paid out. Guarded on settled_at not existing, so a re-run of
-- this migration is a no-op and no member is ever charged twice.
--
-- Read this before changing it: under the old rules every verdict moved
-- the author's realness the moment it landed. The correction exists only
-- to stop those same points being counted a SECOND time by the new
-- settlement pass. Three cases, and they are deliberately disjoint:
--
--   (i)   proof shown, clock already stopped — it concluded under the old
--         rules and would earn exactly the same points under the new
--         ones. Mark it settled at its deadline with the delta it already
--         paid. No score changes.
--   (ii)  proof shown, clock still running — these are the points that
--         were paid early, which is the whole bug. REVERSE them now and
--         leave settled_at NULL so settle_pledges() pays them at the
--         deadline instead. This temporarily LOWERS those members'
--         realness, and that is the honest reading: they have not earned
--         it yet, because the thing they promised is not finished. The
--         dip is restored the moment their clock stops, and the total
--         over the life of the pledge is unchanged. Showing a score that
--         has already banked an unfinished pledge is the lie we came to
--         fix; showing a lower number for a few days is not.
--   (iii) already lapsed — the −5 drain landed long ago. Record it as a
--         conclusion so the verdict book closes and settle_pledges()
--         never revisits it. No score changes.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'posts' and column_name = 'settled_at') then

    alter table public.posts add column settled_at timestamptz;
    alter table public.posts add column settled_delta int not null default 0;

    -- (i) delivered and the clock has stopped: already concluded, in fact
    -- if not in name. coalesce covers the pathological pledge with no
    -- deadline at all — it can never conclude on a clock, so its books
    -- close at the moment proof landed.
    update public.posts p
       set settled_at = coalesce(p.deadline, p.proof_at, now()),
           settled_delta = coalesce((select sum(v.value) from public.pledge_verdicts v
                                      where v.post_id = p.id), 0)::int
     where p.kind = 'pledge'
       and p.proof_at is not null
       and p.lapsed = false
       and (p.deadline is null or p.deadline < now());

    -- (ii) delivered but still running: take the early payout back.
    update public.profiles pr
       set realness = pr.realness - sub.total
      from (select p.author_id, sum(v.value)::int as total
              from public.posts p
              join public.pledge_verdicts v on v.post_id = p.id
             where p.kind = 'pledge'
               and p.proof_at is not null
               and p.lapsed = false
               and p.deadline >= now()
             group by p.author_id) sub
     where pr.id = sub.author_id;

    -- (iii) lapsed: the drain already happened. Just close the book.
    update public.posts p
       set settled_at = coalesce(p.deadline, now()),
           settled_delta = -5
     where p.kind = 'pledge'
       and p.lapsed = true;
  end if;
end $$;

-- The settlement pass reads exactly this shape: a pledge whose clock has
-- stopped and whose books are still open.
create index if not exists posts_unsettled_idx on public.posts (deadline)
  where kind = 'pledge' and settled_at is null;


-- ---------- notifications: the author hears their own settlement ----------
-- notify() refuses to notify you about yourself, which is right for every
-- kind but the two the CIRCLE does to you rather than a person: 'lapse'
-- was already exempt, and 'settled' has to be too. Without this line every
-- settlement notification is silently swallowed by the WHERE clause.
create or replace function public.notify(u uuid, actor uuid, k text, p uuid, m text default '')
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, actor_id, kind, post_id, meta)
  select u, actor, k, p, m
  where u is not null and (u <> actor or k in ('lapse', 'settled'));
$$;

-- 'settled' joins the list. The constraint was written inline in
-- 20260729000000_checks_notifications.sql, so its name is whatever
-- Postgres chose; find it by the column it constrains rather than by a
-- name we are guessing at.
do $$
declare c record;
begin
  for c in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.notifications'::regclass
       and con.contype = 'c'
       and (select a.attnum from pg_attribute a
             where a.attrelid = con.conrelid and a.attname = 'kind') = any (con.conkey)
  loop
    execute format('alter table public.notifications drop constraint %I', c.conname);
  end loop;

  alter table public.notifications add constraint notifications_kind_check
    check (kind in ('reaction', 'comment', 'check', 'verdict', 'proof', 'lapse', 'settled'));
end $$;


-- ---------- apply_verdict: records the vote, moves nothing ----------
-- A verdict is now signal, not score. It is written down, it is shown as
-- a running tally, and it is worth exactly zero realness until the clock
-- stops. After this function, profiles.realness for a pledge is written
-- in ONE place in the entire database: settle_pledges(). If you are here
-- looking for where pledge points move, it is not here. It is there.
create or replace function public.apply_verdict()
returns trigger language plpgsql security definer set search_path = public as $$
declare author uuid; concluded timestamptz;
begin
  if tg_op = 'INSERT' then
    select p.author_id, p.settled_at into author, concluded from posts p where p.id = new.post_id;
    if author = new.user_id then raise exception 'you cannot verify your own pledge'; end if;
    if (select proof_at from posts where id = new.post_id) is null then
      raise exception 'no proof to judge yet';
    end if;
    if concluded is not null then
      raise exception 'this pledge has concluded; the verdict book is closed';
    end if;
    return new;

  elsif tg_op = 'DELETE' then
    -- A cascade is not a withdrawal. When a member leaves, or a post is
    -- deleted, their verdict rows go with them — and a closed verdict book
    -- must never be the thing that blocks someone from erasing themselves.
    -- Depth > 1 means we were reached through a foreign key action, not by
    -- a member clicking their own thumb off.
    if pg_trigger_depth() > 1 then return old; end if;

    select p.settled_at into concluded from posts p where p.id = old.post_id;
    if concluded is not null then
      raise exception 'this pledge has concluded; the verdict book is closed';
    end if;
    -- Nothing was ever applied on insert, so there is nothing to reverse.
    return old;
  end if;
  return null;
end;
$$;
drop trigger if exists trg_apply_verdict on public.pledge_verdicts;
create trigger trg_apply_verdict after insert or delete on public.pledge_verdicts
  for each row execute function public.apply_verdict();


-- ---------- settle_pledges: the only place pledge realness moves ----------
-- Two passes, both idempotent, both guarded by a flag the pass itself sets:
-- the lapse pass by lapsed = false, the conclude pass by settled_at is null.
-- Calling this twice in one transaction settles nothing the second time.
create or replace function public.settle_pledges()
returns int language plpgsql security definer set search_path = public as $$
declare n_lapsed int := 0; n_concluded int := 0;
begin
  -- ---------- pass 1: the clock ran out and nothing was shown ----------
  -- A lapse is also a conclusion, so it stamps settled_at too: the −5 is
  -- the delta, and the verdict book closes with it.
  create temp table if not exists _lapsed (id uuid, author_id uuid) on commit drop;
  delete from _lapsed;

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

  -- the author hears it…
  perform notify(l.author_id, l.author_id, 'lapse', l.id) from _lapsed l;
  -- …and so does everyone who was checking
  perform notify(c.user_id, l.author_id, 'proof', l.id, 'lapsed')
  from _lapsed l join pledge_checks c on c.post_id = l.id;

  -- ---------- pass 2: proof was shown and the clock has now stopped ----------
  -- This is the moment the running tally becomes a score. Every verdict
  -- cast during the window is summed once, here, and applied once, here.
  -- A quiet circle sums to zero, and zero is a legitimate outcome: the
  -- pledge concluded, nobody argued, no points either way.
  create temp table if not exists _concluded (id uuid, author_id uuid, delta int) on commit drop;
  delete from _concluded;

  with concluding as (
    update posts p
       set settled_at = now(),
           settled_delta = coalesce((select sum(v.value) from pledge_verdicts v
                                      where v.post_id = p.id), 0)::int
     where p.kind = 'pledge'
       and p.proof_at is not null
       and p.settled_at is null
       and p.deadline < now()
    returning p.id, p.author_id, p.settled_delta
  )
  insert into _concluded select id, author_id, settled_delta from concluding;
  select count(*) into n_concluded from _concluded;

  update profiles pr set realness = pr.realness + sub.total
  from (select author_id, sum(delta)::int as total from _concluded group by author_id) sub
  where pr.id = sub.author_id;

  perform notify(c.author_id, c.author_id, 'settled', c.id, c.delta::text) from _concluded c;

  -- Both passes filter kind = 'pledge'. Polls also carry a deadline, and
  -- nothing in here may ever touch one: a closed poll has a count, not a
  -- score.
  return n_lapsed + n_concluded;
end;
$$;


-- ============================================================
-- 2. FEATURE B — the proof log
-- ============================================================

create table if not exists public.pledge_proofs (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text check (char_length(body) <= 2000),
  image_url text,
  day_index int not null,   -- 1-based day of the pledge window, server-stamped
  day_date date not null,   -- the calendar day it landed, server-stamped
  created_at timestamptz not null default now()
);
create index if not exists pledge_proofs_post_day_idx on public.pledge_proofs (post_id, day_index);

alter table public.pledge_proofs enable row level security;

drop policy if exists proofs_read on public.pledge_proofs;
create policy proofs_read on public.pledge_proofs for select using (public.is_member());
-- No insert policy on purpose. add_proof_entry() below is the only door,
-- the same way claim_seat is the only door to invites — a client that could
-- insert here could write its own day_index, which is the one number in the
-- log the author must not be able to choose.

-- One entry per image, one call per upload. The day stamp is computed here
-- and never accepted from the client.
create or replace function public.add_proof_entry(p_post_id uuid, p_body text, p_image_urls text[])
returns int language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  me uuid := auth.uid();
  pl record;
  body_clean text := nullif(btrim(coalesce(p_body, '')), '');
  urls text[];
  dd date := current_date;
  di int;
  first_ever boolean;
  n int := 0;
  u text;
begin
  if me is null then raise exception 'not signed in'; end if;

  select p.author_id, p.kind, p.deadline, p.proof_at, p.settled_at, p.created_at
    into pl from posts p where p.id = p_post_id;

  if not found then raise exception 'that pledge is not in the record'; end if;
  if pl.author_id <> me then raise exception 'only the author can show proof'; end if;
  if pl.kind <> 'pledge' then raise exception 'proof belongs to pledges'; end if;
  if pl.deadline < now() then raise exception 'the clock ran out; the record stands'; end if;
  if pl.settled_at is not null then raise exception 'this pledge has concluded'; end if;

  -- Drop blanks but keep the author's order: the order they picked the
  -- images is the order the day reads in.
  select coalesce(array_agg(btrim(x.url) order by x.ord), '{}'::text[])
    into urls
    from unnest(coalesce(p_image_urls, '{}'::text[])) with ordinality as x(url, ord)
   where nullif(btrim(x.url), '') is not null;

  if coalesce(array_length(urls, 1), 0) = 0 and body_clean is null then
    raise exception 'nothing to show';
  end if;

  -- Calendar days, not elapsed hours. A pledge made at 11pm and proven at
  -- 1am is Day 1 → Day 2, because that is what the author actually lived.
  di := greatest(1, (dd - pl.created_at::date) + 1);
  first_ever := pl.proof_at is null;

  if coalesce(array_length(urls, 1), 0) = 0 then
    -- text-only day: showed up, nothing to photograph
    insert into pledge_proofs (post_id, author_id, body, image_url, day_index, day_date)
    values (p_post_id, me, body_clean, null, di, dd);
    n := 1;
  else
    -- the note belongs to the day, not to every frame of it, so it rides
    -- on the first row only
    foreach u in array urls loop
      insert into pledge_proofs (post_id, author_id, body, image_url, day_index, day_date)
      values (p_post_id, me, case when n = 0 then body_clean else null end, u, di, dd);
      n := n + 1;
    end loop;
  end if;

  if first_ever then
    -- posts.proof_at is written exactly once, on the first ever entry, and
    -- this is why guard_pledge_proof() lets it through: that trigger only
    -- refuses a proof_at change when old.proof_at is ALREADY non-null. Every
    -- later entry leaves the column alone, so the guard never sees a second
    -- delivery. Keeping proof_at as the "has shown something" flag also
    -- leaves pledgeStatus(), the verdict eligibility check in
    -- apply_verdict(), the lapse pass, and trg_notify_proof working
    -- untouched — none of them had to learn about the log.
    -- The legacy inline columns are filled from the first entry as well:
    -- they stay the audit trail and the read fallback, and a row with
    -- proof_at set but proof_body empty would render as an empty receipt to
    -- anything still reading them.
    update posts
       set proof_at = now(),
           proof_body = coalesce(proof_body, body_clean),
           proof_image_url = coalesce(proof_image_url, urls[1])
     where id = p_post_id;
  else
    -- Checkers want every day, not just the first. The first entry is
    -- already announced by trg_notify_proof, which fires on the null →
    -- not-null flip of proof_at above; this covers entry two onward. One
    -- ping per upload, never two for the same one.
    perform notify(c.user_id, me, 'proof', p_post_id)
    from pledge_checks c where c.post_id = p_post_id;
  end if;

  return n;
end;
$$;

revoke all on function public.add_proof_entry(uuid, text, text[]) from anon;
grant execute on function public.add_proof_entry(uuid, text, text[]) to authenticated;

-- Back-fill the legacy inline proof into the log so pledges that already
-- exist read as a log with one day in it, not as a pledge with nothing
-- shown. Skips anything that already has an entry, so it is safe to re-run
-- and can never duplicate a day.
insert into public.pledge_proofs (post_id, author_id, body, image_url, day_index, day_date, created_at)
select p.id, p.author_id, p.proof_body, p.proof_image_url,
       greatest(1, (p.proof_at::date - p.created_at::date) + 1),
       p.proof_at::date, p.proof_at
from public.posts p
where p.kind = 'pledge' and p.proof_at is not null
  and not exists (select 1 from public.pledge_proofs x where x.post_id = p.id);


-- ============================================================
-- 3. FEATURE A — polls
-- ============================================================

-- kind gains 'poll'. The constraint was created inline by
-- `add column ... check (kind in ('post','pledge'))` in TWO migrations, so
-- again: find it by the column it constrains, not by a name.
do $$
declare c record;
begin
  for c in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.posts'::regclass
       and con.contype = 'c'
       and (select a.attnum from pg_attribute a
             where a.attrelid = con.conrelid and a.attname = 'kind') = any (con.conkey)
  loop
    execute format('alter table public.posts drop constraint %I', c.conname);
  end loop;

  alter table public.posts add constraint posts_kind_check
    check (kind in ('post', 'pledge', 'poll'));
end $$;

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  idx int not null,
  label text not null check (char_length(label) between 1 and 120),
  unique (post_id, idx)
);

-- One vote per member per poll, and the primary key is what says so.
-- Changing your mind is a delete and an insert, not a second row.
create table if not exists public.poll_votes (
  post_id uuid not null references public.posts (id) on delete cascade,
  option_id uuid not null references public.poll_options (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists poll_votes_option_idx on public.poll_votes (option_id);
create index if not exists poll_votes_user_idx on public.poll_votes (user_id);

alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

drop policy if exists poll_options_read on public.poll_options;
create policy poll_options_read on public.poll_options for select using (public.is_member());
-- no insert policy: create_poll() is the only door

drop policy if exists poll_votes_read on public.poll_votes;
create policy poll_votes_read on public.poll_votes for select using (public.is_member());
drop policy if exists poll_votes_insert on public.poll_votes;
create policy poll_votes_insert on public.poll_votes for insert
  with check (user_id = auth.uid() and public.is_member());
drop policy if exists poll_votes_delete on public.poll_votes;
create policy poll_votes_delete on public.poll_votes for delete using (user_id = auth.uid());

-- The question and its options land in one transaction. A poll that
-- half-exists is a poll with no options, which is not a question, so this
-- is a function and not three client calls.
create or replace function public.create_poll(
  p_body text, p_image_url text, p_options text[], p_closes_at timestamptz
) returns uuid language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  me uuid := auth.uid();
  clean text[] := '{}'::text[];
  o text;
  t text;
  new_id uuid;
  i int;
begin
  if me is null then raise exception 'not signed in'; end if;
  if not public.is_member() then
    raise exception 'take your seat before you put a question to the room';
  end if;

  if nullif(btrim(coalesce(p_body, '')), '') is null then
    raise exception 'a poll still needs a question. say the true thing.';
  end if;
  if char_length(btrim(p_body)) > 2000 then
    raise exception 'that question runs past 2000 characters. a poll is a decision, not an essay.';
  end if;

  foreach o in array coalesce(p_options, '{}'::text[]) loop
    t := btrim(coalesce(o, ''));
    if t <> '' then
      if char_length(t) > 120 then
        raise exception 'an option has to fit in 120 characters: "%…"', left(t, 40);
      end if;
      if exists (select 1 from unnest(clean) as e(v) where lower(e.v) = lower(t)) then
        raise exception 'two options say the same thing: "%". give the room a real choice.', t;
      end if;
      clean := clean || t;
    end if;
  end loop;

  if coalesce(array_length(clean, 1), 0) < 2 then
    raise exception 'a poll needs at least two options. one option is a statement.';
  end if;
  if array_length(clean, 1) > 6 then
    raise exception 'six options is the ceiling. past that nobody is deciding anything.';
  end if;

  if p_closes_at is not null and p_closes_at <= now() then
    raise exception 'a poll cannot close in the past. pick a time the room can still reach.';
  end if;

  -- deadline doubles as the close time; a poll with no deadline stays open
  insert into posts (author_id, body, image_url, kind, deadline)
  values (me, btrim(p_body), nullif(btrim(coalesce(p_image_url, '')), ''), 'poll', p_closes_at)
  returning id into new_id;

  for i in 1 .. array_length(clean, 1) loop
    insert into poll_options (post_id, idx, label) values (new_id, i - 1, clean[i]);
  end loop;

  return new_id;
end;
$$;

revoke all on function public.create_poll(text, text, text[], timestamptz) from anon;
grant execute on function public.create_poll(text, text, text[], timestamptz) to authenticated;

-- What a vote is allowed to be. Authors voting on their own poll IS allowed
-- — you asked the room, you are in the room.
create or replace function public.guard_poll_vote()
returns trigger language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  pl record;
  row_post uuid;
  row_option uuid;
begin
  if tg_op = 'DELETE' then
    row_post := old.post_id; row_option := old.option_id;
  else
    row_post := new.post_id; row_option := new.option_id;
  end if;

  -- A cascade is not a withdrawal. When a poll is deleted, or a member
  -- leaves, these rows go with it — and neither a closed poll nor a missing
  -- one may be the thing that blocks an erasure. Depth > 1 means a foreign
  -- key action brought us here, not a member.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;

  select p.kind, p.deadline into pl from posts p where p.id = row_post;

  if not found then
    -- the parent post is already gone; there is nothing left to protect
    if tg_op = 'DELETE' then return old; end if;
    raise exception 'that poll is not in the record';
  end if;
  if pl.kind <> 'poll' then raise exception 'that is not a poll'; end if;

  if tg_op <> 'DELETE' then
    if not exists (select 1 from poll_options o where o.id = row_option and o.post_id = row_post) then
      raise exception 'that option is not on this poll';
    end if;
  end if;

  -- Once a poll closes its record is fixed: no new votes, no changes, and
  -- no quiet withdrawals either.
  if pl.deadline is not null and pl.deadline <= now() then
    if tg_op = 'DELETE' then
      raise exception 'this poll has closed; the count stands';
    else
      raise exception 'this poll has closed';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_poll_vote on public.poll_votes;
create trigger trg_guard_poll_vote before insert or update or delete on public.poll_votes
  for each row execute function public.guard_poll_vote();


-- make the API notice all of it RIGHT NOW (no restart needed)
notify pgrst, 'reload schema';
