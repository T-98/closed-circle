-- ============================================================
-- Notifications: the circle tells you when it acts on you.
-- Rows are written ONLY by database triggers (security definer),
-- read by their recipient, and streamed to the browser over
-- Supabase Realtime (websockets). Idempotent — safe to re-run.
-- ============================================================

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,   -- recipient
  actor_id uuid not null references public.profiles (id) on delete cascade,  -- who did it
  kind text not null check (kind in ('reaction', 'comment', 'check', 'verdict', 'proof', 'lapse')),
  post_id uuid references public.posts (id) on delete cascade,
  meta text not null default '',
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unseen_idx on public.notifications (user_id) where seen = false;

alter table public.notifications enable row level security;
drop policy if exists notif_read on public.notifications;
create policy notif_read on public.notifications for select using (user_id = auth.uid());
drop policy if exists notif_mark_seen on public.notifications;
create policy notif_mark_seen on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- no insert policy on purpose: only the triggers below write rows

-- helper: write a notification, never to yourself (except your own lapse)
create or replace function public.notify(u uuid, actor uuid, k text, p uuid, m text default '')
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, actor_id, kind, post_id, meta)
  select u, actor, k, p, m
  where u is not null and (u <> actor or k = 'lapse');
$$;

-- reactions → post author
create or replace function public.notify_reaction()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify((select author_id from posts where id = new.post_id), new.user_id, 'reaction', new.post_id, new.kind);
  return new;
end; $$;
drop trigger if exists trg_notify_reaction on public.post_reactions;
create trigger trg_notify_reaction after insert on public.post_reactions
  for each row execute function public.notify_reaction();

-- comments → post author (and the parent commenter on replies)
create or replace function public.notify_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare post_author uuid; parent_author uuid;
begin
  select author_id into post_author from posts where id = new.post_id;
  perform notify(post_author, new.author_id, 'comment', new.post_id);
  if new.parent_id is not null then
    select author_id into parent_author from comments where id = new.parent_id;
    if parent_author is distinct from post_author then
      perform notify(parent_author, new.author_id, 'comment', new.post_id);
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists trg_notify_comment on public.comments;
create trigger trg_notify_comment after insert on public.comments
  for each row execute function public.notify_comment();

-- realness checks → pledge author
create or replace function public.notify_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify((select author_id from posts where id = new.post_id), new.user_id, 'check', new.post_id);
  return new;
end; $$;
drop trigger if exists trg_notify_check on public.pledge_checks;
create trigger trg_notify_check after insert on public.pledge_checks
  for each row execute function public.notify_check();

-- verdicts → pledge author (the points already moved; now they hear it)
create or replace function public.notify_verdict()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify((select author_id from posts where id = new.post_id), new.user_id, 'verdict', new.post_id, new.value::text);
  return new;
end; $$;
drop trigger if exists trg_notify_verdict on public.pledge_verdicts;
create trigger trg_notify_verdict after insert on public.pledge_verdicts
  for each row execute function public.notify_verdict();

-- proof delivered → everyone checking that pledge owes a verdict
create or replace function public.notify_proof()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.proof_at is not null and old.proof_at is null then
    perform notify(c.user_id, new.author_id, 'proof', new.id)
    from pledge_checks c where c.post_id = new.id;
  end if;
  return new;
end; $$;
drop trigger if exists trg_notify_proof on public.posts;
create trigger trg_notify_proof after update on public.posts
  for each row execute function public.notify_proof();

-- lapse settlement now also notifies the author and their checkers
create or replace function public.settle_pledges()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  create temp table if not exists _lapsed (id uuid, author_id uuid) on commit drop;
  delete from _lapsed;

  with lapsing as (
    update posts set lapsed = true
    where kind = 'pledge' and proof_at is null and lapsed = false and deadline < now()
    returning id, author_id
  )
  insert into _lapsed select id, author_id from lapsing;

  update profiles p set realness = p.realness - 5 * sub.cnt
  from (select author_id, count(*) as cnt from _lapsed group by author_id) sub
  where p.id = sub.author_id;

  -- the author hears it…
  perform notify(l.author_id, l.author_id, 'lapse', l.id) from _lapsed l;
  -- …and so does everyone who was checking
  perform notify(c.user_id, l.author_id, 'proof', l.id, 'lapsed')
  from _lapsed l join pledge_checks c on c.post_id = l.id;

  get diagnostics n = row_count;
  return n;
end;
$$;

-- stream inserts to the browser (websockets via Supabase Realtime)
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
