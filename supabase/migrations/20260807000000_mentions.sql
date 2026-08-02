-- ============================================================
-- Mentions: @handle taps one member on the shoulder. @everyone taps 500.
--
-- Two rules decide the whole shape of this migration.
--
-- 1. THE DATABASE PARSES THE BODY. Not the client. A client that hands
--    over its own list of mentions is a client that can POST
--    {"mentions": [all 500 ids]} without typing a single @, and can
--    quietly name people who were never named. So the triggers below
--    read posts.body / comments.body themselves and derive the
--    recipients from the text that is actually on the record.
--    lib/types.ts exports MENTION_RE and parseMentions() with the same
--    rules so the composer can PREVIEW and WARN — but this file is the
--    authority, and if the two ever disagree, this file wins.
--
-- 2. @everyone IS A LOADED GUN IN A ROOM THIS SIZE, so it is rate
--    limited to once per member per 24h, recorded in mention_blasts,
--    and — critically — SILENTLY SKIPPED when the member is still
--    cooling down. It must not raise: raising here would abort the
--    INSERT that fired the trigger and throw away what the member
--    wrote. The composer asks can_blast_everyone() before they hit
--    post, so a skipped broadcast is never the first they hear of it.
--    Naming twenty people one by one is not a loophole either: at most
--    MENTION_MAX_USERS distinct handles are notified per post.
--
-- And one piece of plumbing that matters more than it looks like it
-- does. trg_push_fanout (20260802000000) is AFTER INSERT ... FOR EACH
-- ROW on notifications, and each row costs one net.http_post — one edge
-- function invocation. A 500-person @everyone would therefore fire 500
-- invocations for ONE post. So the broadcast rows share a batch_id,
-- push_fanout skips any row that carries one, and fan_mentions makes
-- exactly ONE http_post for the whole batch. The edge function loads
-- the batch and sends every push from that single invocation.
--
-- Idempotent throughout; safe to re-run on any state of the DB.
--
-- pg_safeupdate note: this migration contains no UPDATE and no DELETE
-- of table rows at all, deliberately. Everything it writes is an
-- INSERT. See 20260729000000's `delete from _lapsed;` for why a bare
-- one is a runtime landmine inside a definer function — the GUC follows
-- the CALLER's role, so SECURITY DEFINER buys no exemption.
-- ============================================================


-- ============================================================
-- 1. SCHEMA
-- ============================================================

-- kind gains 'mention' and 'everyone'. The constraint was written inline
-- in 20260729000000_checks_notifications.sql and has been replaced once
-- already (20260804000000), so its name is whatever Postgres or that
-- migration chose. Find it by the column it constrains rather than by a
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
    check (kind in ('reaction', 'comment', 'check', 'verdict', 'proof', 'lapse', 'settled',
                    'mention', 'everyone'));
end $$;

-- The seam that turns 500 http_posts into one. Null on every notification
-- the existing six triggers write, which is exactly why push_fanout can
-- keep behaving as it does today for all of them.
alter table public.notifications add column if not exists batch_id uuid;

-- Partial: the overwhelming majority of rows will never carry a batch.
-- The edge function's only query against this table is `where batch_id = $1`.
create index if not exists notifications_batch_idx on public.notifications (batch_id)
  where batch_id is not null;

-- ---------- the record of who called the room in ----------
-- This table IS the rate limit. It is not a cache of one, it is the
-- authoritative account of every broadcast: who, from where, how many
-- people it reached, and which push batch carried it.
create table if not exists public.mention_blasts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('post', 'comment')),
  source_id uuid not null,
  post_id uuid references public.posts (id) on delete set null,
  recipients int not null default 0,
  batch_id uuid,
  created_at timestamptz not null default now()
);

-- DELIBERATE DEVIATION from `on delete cascade` on post_id, and the
-- reason is the rate limit itself: authors may delete their own posts
-- (init.sql:144 `posts_delete`). Cascading here would mean blast →
-- delete the post → the cooldown row vanishes → blast again, which is
-- not a rate limit, it is a speed bump. `set null` keeps the record
-- standing after the post it rode in on is gone. source_id keeps
-- pointing at the original row for the audit trail and deliberately
-- carries no foreign key, because it is polymorphic (a post or a
-- comment). author_id still cascades, so delete_account() takes the
-- whole trace with it — see §6 of the notes at the bottom.

create index if not exists mention_blasts_author_idx
  on public.mention_blasts (author_id, created_at desc);

alter table public.mention_blasts enable row level security;

-- Who summoned the room and when is a fact about the room, not a secret.
drop policy if exists mention_blasts_read on public.mention_blasts;
create policy mention_blasts_read on public.mention_blasts
  for select using (public.is_member());

-- ...but NOT batch_id. That value is the argument the push edge function takes
-- to fan a broadcast at every member's devices, which makes it a capability,
-- not a fact about the room. The function now demands the service-role key so
-- a leaked batch_id is no longer enough on its own — this is the second lock,
-- because one lock on a 499-device amplifier is not enough. Everything else on
-- the row stays readable, so "who called the room, and when" is still public.
revoke select on public.mention_blasts from authenticated;
grant select (id, author_id, source, source_id, post_id, recipients, created_at)
  on public.mention_blasts to authenticated;
-- no insert policy on purpose: fan_mentions() is the only writer, the way
-- create_poll() is the only door to poll_options.


-- ============================================================
-- 2. THE COOLDOWN
-- ============================================================

-- THE cooldown, written once, here. lib/types.ts EVERYONE_COOLDOWN_HOURS
-- is the same number for the composer's warning copy and MUST be kept in
-- step with this literal — 24 hours. If you change one, change both.
--
-- Takes the author explicitly rather than reading auth.uid(), because
-- fan_mentions() runs inside a trigger and must judge the row's author,
-- not whoever happens to be at the other end of the connection.
-- `recipients > 0` is the definition of "the blast actually went out": a
-- broadcast that reached nobody must not burn a member's daily shot.
create or replace function public.everyone_cooldown_until(p_author uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select x.next_at
  from (
    select b.created_at + interval '24 hours' as next_at
      from mention_blasts b
     where b.author_id = p_author
       and b.recipients > 0
     order by b.created_at desc
     limit 1
  ) x
  where x.next_at > now();
$$;

-- `from public` is the load-bearing word here, not decoration: CREATE
-- FUNCTION grants EXECUTE to PUBLIC by default and anon/authenticated
-- inherit it, so revoking from those two roles ALONE leaves the function
-- callable at POST /rest/v1/rpc/. This one takes the member as an
-- argument, so exposing it would let anyone read anyone's cooldown.
-- can_blast_everyone() below is SECURITY DEFINER and therefore reaches it
-- as the owner regardless.
revoke all on function public.everyone_cooldown_until(uuid) from public, anon, authenticated;

-- What the composer asks before it lets someone type @everyone: NULL
-- means go ahead, a timestamp means "not until then". Not signed in
-- returns null rather than raising — this is a UI hint, and an
-- unauthenticated caller has no composer to warn.
create or replace function public.can_blast_everyone()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select public.everyone_cooldown_until(auth.uid());
$$;

-- House pattern, kept as-is deliberately, unlike the two above: PUBLIC
-- retains EXECUTE, so an anon caller can still reach this. That is fine
-- HERE and only here — it takes no arguments and reads auth.uid(), so
-- with no session it can only ever answer null about nobody. The
-- difference between this and fan_mentions is the difference between
-- hygiene and a lock, which is why one says `from public` and one does not.
revoke all on function public.can_blast_everyone() from anon;
grant execute on function public.can_blast_everyone() to authenticated;


-- ============================================================
-- 3. fan_mentions — the engine
-- ============================================================
-- search_path mirrors push_fanout() exactly: it needs private.push_config
-- and net.http_post, and gen_random_uuid() lives in extensions on Supabase.
create or replace function public.fan_mentions(
  p_source text, p_source_id uuid, p_author uuid, p_body text, p_post_id uuid
) returns void
language plpgsql
security definer
set search_path = public, private, extensions, pg_catalog
as $$
declare
  cfg private.push_config;
  v_handles text[];
  v_batch uuid;
  v_recipients int := 0;
  v_skip uuid[] := '{}'::uuid[];
  v_target uuid;
  h record;
begin
  if p_author is null or p_body is null then return; end if;
  -- Most posts contain no @ at all. Cheapest possible exit before any
  -- regex work, on the hottest write path in the app.
  if position('@' in p_body) = 0 then return; end if;

  -- ---------- parse, in first-appearance order ----------
  -- Mirrors MENTION_RE in lib/types.ts character for character. Postgres
  -- has no lookbehind, so the leading boundary is a CAPTURED group rather
  -- than (?<!...) — m[1] is the boundary, m[2] is the handle. That
  -- boundary is what keeps `foo@bar.com` from reading as a mention of
  -- bar. ^ matches only the start of the string here (no 'n' flag), which
  -- is what the JS regex does without 'm'. Length 2..30 matches the
  -- profiles.handle constraint. WITH ORDINALITY preserves the order the
  -- handles were typed in, so the MENTION_MAX_USERS cap below cuts at a
  -- deterministic place instead of wherever the hash landed.
  select array_agg(s.handle order by s.first_at) into v_handles
  from (
    select lower(m[2]) as handle, min(t.idx) as first_at
      from regexp_matches(p_body, '(^|[^A-Za-z0-9_/])@([A-Za-z0-9-]{2,30})', 'g')
             with ordinality as t(m, idx)
     group by lower(m[2])
  ) s;

  if v_handles is null then return; end if;

  -- ---------- @everyone ----------
  if 'everyone' = any (v_handles) then
    -- Serialize a member's broadcasts against themselves. Two parallel
    -- requests (a double-tapped post button) would otherwise both read a
    -- clean cooldown under read-committed and both go out — 1000 rows and
    -- two push batches for one intent. Per-author key, taken only on this
    -- branch, so an ordinary post never waits on a lock. Same instrument
    -- claim_seat() uses to stop seat 500 being handed out twice.
    perform pg_advisory_xact_lock(hashtext('closed-circle-everyone:' || p_author::text));

    -- Still cooling down: skip the broadcast and say nothing. NOT an
    -- exception — this runs inside the INSERT that created the post, so
    -- raising would roll back the member's writing to punish them for one
    -- word. The individual @handles below still go out.
    if public.everyone_cooldown_until(p_author) is null then
      v_batch := gen_random_uuid();

      -- One statement, 500 rows, one batch_id. Written straight into
      -- notifications rather than through notify() because notify() is
      -- one row per call and this is the exact case that must not be —
      -- hence the explicit `pr.id <> p_author`, which is the self-notify
      -- rule notify() would otherwise have applied for us.
      insert into notifications (user_id, actor_id, kind, post_id, meta, batch_id)
      select pr.id, p_author, 'everyone', p_post_id, p_source, v_batch
        from profiles pr
       where pr.seat_no is not null
         and pr.id <> p_author;
      get diagnostics v_recipients = row_count;

      insert into mention_blasts (author_id, source, source_id, post_id, recipients, batch_id)
      values (p_author, p_source, p_source_id, p_post_id, v_recipients, v_batch);

      -- ---------- exactly one dispatch for the whole batch ----------
      -- The reason batch_id exists. push_fanout() skips these rows, so
      -- this single call is the only push traffic a 500-person broadcast
      -- generates. 60s rather than push_fanout's 4s because this
      -- invocation does 500 devices' worth of work, not one member's:
      -- it walks the room in chunks of 50 and gives itself a 45s budget
      -- (BUDGET_MS in supabase/functions/push/index.ts). This number must
      -- stay ABOVE that budget. pg_net's timeout is libcurl's
      -- CURLOPT_TIMEOUT_MS, so a shorter one here aborts the socket while
      -- the function is still sending — the edge runtime can read that as
      -- a client disconnect and kill the isolate mid-blast, truncating the
      -- exact thing the batch exists to make whole, and silently.
      -- An empty room needs no call at all.
      if v_recipients > 0 then
        select * into cfg from private.push_config where id = 1;
        if cfg.function_url is not null then
          perform net.http_post(
            url     := cfg.function_url,
            headers := jsonb_build_object(
                         'Content-Type', 'application/json',
                         'Authorization', 'Bearer ' || cfg.service_key),
            body    := jsonb_build_object('batch_id', v_batch),
            timeout_milliseconds := 60000
          );
        end if;
      end if;
      -- push_config empty means no push has ever been configured here.
      -- Behave exactly as the app does today: websocket only, no error.
    end if;
  end if;

  -- ---------- who already hears about this comment anyway ----------
  -- trg_notify_comment (20260729000000) pings the post author on EVERY
  -- comment, and the parent commenter on a reply. Sending those same
  -- people a 'mention' for the same comment is two notification rows and
  -- two phone buzzes for one keystroke, pointing at the same post, naming
  -- the same actor. So the mention yields to the notification that was
  -- already going to arrive. Computed rather than looked up in
  -- notifications, because trigger fire order is alphabetical and
  -- trg_fan_mentions_comment sorts BEFORE trg_notify_comment — the row we
  -- would be looking for does not exist yet.
  --
  -- @everyone above is deliberately NOT filtered this way: it is a
  -- different fact ("the room was called in", once a day, at most), and
  -- excluding the post author would make mention_blasts.recipients depend
  -- on where the @ was typed, which would make the record lie.
  if p_source = 'comment' then
    select coalesce(array_agg(s.uid), '{}'::uuid[]) into v_skip
    from (
      select po.author_id as uid
        from comments c
        join posts po on po.id = c.post_id
       where c.id = p_source_id
      union
      select pc.author_id
        from comments c
        join comments pc on pc.id = c.parent_id
       where c.id = p_source_id and c.parent_id is not null
    ) s
    where s.uid is not null;
  end if;

  -- ---------- individual @handles ----------
  -- MENTION_MAX_USERS: naming people one at a time must not add up to an
  -- unthrottled @everyone. 10, and lib/types.ts MENTION_MAX_USERS must
  -- match — it is what tells the composer which names it is about to drop.
  -- Everything past the cap is ignored, in typing order.
  --
  -- Routed through notify() rather than inserted directly, so its
  -- self-notification rule (u <> actor) and its null guard both apply, and
  -- so trg_push_fanout picks each row up the ordinary per-row way. One
  -- mention is one push; there is nothing to batch.
  for h in
    select u.handle
      from unnest(v_handles) with ordinality as u(handle, ord)
     where u.handle <> 'everyone'
     order by u.ord
     limit 10
  loop
    -- Cleared every pass on purpose. SELECT INTO does assign NULL when it
    -- finds nothing, but the failure mode if that ever stopped being true
    -- is notifying the PREVIOUS handle's owner twice, and that is not a
    -- bug worth leaving to a documented guarantee.
    v_target := null;

    -- Seated members only, and lower() on both sides because
    -- profiles.handle is already constrained to lowercase but the typed
    -- @Handle is not. A handle nobody holds is a typo, and a typo is not
    -- an error: ignored in silence.
    select pr.id into v_target
      from profiles pr
     where lower(pr.handle) = h.handle
       and pr.seat_no is not null
     limit 1;

    if v_target is not null and not (v_target = any (v_skip)) then
      perform notify(v_target, p_author, 'mention', p_post_id, p_source);
    end if;
  end loop;
end;
$$;

-- Nothing but the two triggers below may call this, and this line is the
-- single most important grant in the file. fan_mentions is SECURITY
-- DEFINER and takes p_author as an ARGUMENT: reachable as an RPC, it is a
-- 500-person broadcast forged in another member's name, with the parser,
-- the cap and the cooldown all bypassed in one request. `from public`
-- again — without it the other two names are cosmetic.
revoke all on function public.fan_mentions(text, uuid, uuid, text, uuid) from public, anon, authenticated;

-- And the same hole one level down, which this migration is what finally
-- makes worth closing. notify() (20260729000000) is SECURITY DEFINER, takes
-- the recipient, the actor AND the kind as arguments, and was never revoked
-- — so PUBLIC has held EXECUTE on it all along and anyone with the anon key
-- could forge any notification to any member in any member's name. Sealing
-- fan_mentions above while leaving that open would be theatre: the two new
-- kinds this file adds are the loudest yet, since 'everyone' is what a
-- member's phone shows as the room being called. Safe to revoke: every
-- caller in the tree (notify_reaction, notify_comment, notify_check,
-- notify_verdict, notify_proof, settle_pledges, fan_mentions) is itself
-- SECURITY DEFINER and so reaches it as the owner, and no client calls it.
revoke all on function public.notify(uuid, uuid, text, uuid, text) from public, anon, authenticated;


-- ============================================================
-- 4. push_fanout skips batched rows
-- ============================================================
-- Restated in full from 20260802000000 because `create or replace`
-- replaces the whole body; the only change is the early return.
create or replace function public.push_fanout()
returns trigger
language plpgsql security definer set search_path = public, private, extensions, pg_catalog
as $$
declare cfg private.push_config;
begin
  -- A batched row has already been dispatched — fan_mentions() made ONE
  -- http_post carrying the whole batch_id, and the edge function is
  -- sending every push in it from that single invocation. Firing per row
  -- here would be 500 edge function invocations for one @everyone: the
  -- exact stampede the batch exists to prevent.
  if new.batch_id is not null then return new; end if;

  select * into cfg from private.push_config where id = 1;
  if cfg.function_url is null then return new; end if;

  perform net.http_post(
    url     := cfg.function_url,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || cfg.service_key),
    body    := jsonb_build_object('notification_id', new.id),
    timeout_milliseconds := 4000
  );
  return new;
end;
$$;

drop trigger if exists trg_push_fanout on public.notifications;
create trigger trg_push_fanout after insert on public.notifications
  for each row execute function public.push_fanout();


-- ============================================================
-- 5. TRIGGERS
-- ============================================================
-- Thin wrappers: a trigger function takes no typed arguments, and
-- fan_mentions() wants five.
--
-- AFTER INSERT does NOT make a failure here harmless, which an earlier draft
-- of this comment claimed. An AFTER trigger still runs inside the inserting
-- transaction, so a raise rolls the post back: a bug in fan_mentions would
-- not degrade mentions, it would stop all 500 members from posting at all.
-- BEFORE vs AFTER changes ordering, not transactionality.
--
-- So the call is wrapped. Mentions are an addition; posting is the product,
-- and the asymmetry decides it: a broken mention must lose the mention, never
-- the post. Swallowing is what hid the settle_pledges outage for a week, so
-- this one is swallowed LOUDLY -- raise warning puts it in the Postgres log
-- with its SQLSTATE, which is the difference between quiet and invisible.
--
-- The '@' test sits in the wrapper, before the exception block, because a
-- plpgsql exception handler opens a subtransaction on every call. Almost no
-- post contains an @, and those should pay nothing at all.
--
-- SECURITY DEFINER on the wrappers is REQUIRED, not habit. fan_mentions
-- was just revoked from PUBLIC, so a wrapper running as the invoker would
-- hit "permission denied for function fan_mentions" on every post any
-- member writes. Definer means the wrapper body reaches it as the owner.
-- These two need no revoke of their own: a function returning `trigger`
-- cannot be called any other way, by PostgREST or by hand.
--
-- A post is its own thread, so p_post_id is new.id. A comment's mention
-- points at the post it lives under — the notification opens the thread,
-- never a profile (see the edge function's url note).
create or replace function public.fan_mentions_on_post()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if position('@' in coalesce(new.body, '')) = 0 then return new; end if;
  begin
    perform fan_mentions('post', new.id, new.author_id, new.body, new.id);
  exception when others then
    raise warning 'fan_mentions failed on post %: % (%)', new.id, sqlerrm, sqlstate;
  end;
  return new;
end; $$;

drop trigger if exists trg_fan_mentions_post on public.posts;
create trigger trg_fan_mentions_post after insert on public.posts
  for each row execute function public.fan_mentions_on_post();

create or replace function public.fan_mentions_on_comment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if position('@' in coalesce(new.body, '')) = 0 then return new; end if;
  begin
    perform fan_mentions('comment', new.id, new.author_id, new.body, new.post_id);
  exception when others then
    raise warning 'fan_mentions failed on comment %: % (%)', new.id, sqlerrm, sqlstate;
  end;
  return new;
end; $$;

drop trigger if exists trg_fan_mentions_comment on public.comments;
create trigger trg_fan_mentions_comment after insert on public.comments
  for each row execute function public.fan_mentions_on_comment();


-- ============================================================
-- 6. NOTES FOR WHOEVER IS HERE NEXT
-- ============================================================
-- * The edge function contract changed. supabase/functions/push accepts
--   {"notification_id": ...} for every ordinary notification, and now also
--   {"batch_id": ...} for an @everyone: load every notifications row with
--   that batch_id and push each recipient's devices from the one
--   invocation. Until it understands batch_id, @everyone still produces
--   correct in-app rows over Realtime and simply sends no push.
-- * Push is batched; REALTIME IS NOT, and cannot be. notifications is in
--   the supabase_realtime publication, so an @everyone still puts one WAL
--   message per recipient on the wire — that is the same websocket traffic
--   500 individual notifications would make, and it is the remaining cost
--   of the feature. It is bounded by the 24h cooldown, which is the other
--   reason the cooldown exists.
-- * `everyone` is a reserved handle by convention only. profiles.handle
--   permits it, and a member holding it would be shadowed by the
--   broadcast. Nothing here changes an existing handle to find out.
-- * Erasure still takes the whole trace: mention_blasts.author_id is
--   `on delete cascade` on profiles, and profiles cascades from
--   auth.users, so the single `delete from auth.users` in
--   delete_account() removes a member's blast record along with
--   everything else. Their notifications go on both sides as before.

notify pgrst, 'reload schema';
