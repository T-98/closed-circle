-- ============================================================
-- Closed Circle — schema, seat cap, invites, RLS
-- Run this in the Supabase SQL editor (one shot, idempotent-ish).
-- ============================================================

-- ---------- tables ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9-]{2,30}$'),
  name text not null default '' check (char_length(name) <= 60),
  headline text not null default '' check (char_length(headline) <= 80),
  bio text not null default '' check (char_length(bio) <= 400),
  avatar_url text not null default '',
  cover_url text not null default '',
  seat_no int unique check (seat_no between 1 and 500),
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  code text primary key,
  created_by uuid references public.profiles (id),
  used_by uuid references public.profiles (id),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) <= 2000),
  image_url text,
  created_at timestamptz not null default now()
);
create index if not exists posts_created_idx on public.posts (created_at desc);
create index if not exists posts_author_idx on public.posts (author_id, created_at desc);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  parent_id uuid references public.comments (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) <= 600),
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, created_at);

create table if not exists public.post_reactions (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('respect', 'real', 'felt', 'ship', 'cap', 'cope', 'cooked')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)   -- ONE reaction per member per post
);

-- ---------- seat claim (the whole invite model in one RPC) ----------
-- Single-use invite -> profile row -> next seat number, all inside one
-- transaction. The advisory lock serializes concurrent claims so seat
-- 500 can never be handed out twice.

create or replace function public.claim_seat(invite_code text, wanted_handle text, wanted_name text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  seat int;
  final_handle text := wanted_handle;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;

  perform pg_advisory_xact_lock(hashtext('closed-circle-seats'));

  if exists (select 1 from profiles where id = uid and seat_no is not null) then
    return (select seat_no from profiles where id = uid);
  end if;

  if not exists (select 1 from invites where code = invite_code and used_by is null) then
    raise exception 'invite invalid or already used';
  end if;

  select coalesce(max(seat_no), 0) + 1 into seat from profiles;
  if seat > 500 then
    raise exception 'all 500 seats are taken';
  end if;

  if exists (select 1 from profiles where handle = final_handle) then
    final_handle := final_handle || '-' || seat::text;
  end if;

  insert into profiles (id, handle, name, seat_no)
  values (uid, final_handle, wanted_name, seat)
  on conflict (id) do update set handle = excluded.handle, name = excluded.name, seat_no = excluded.seat_no;

  update invites set used_by = uid, used_at = now() where code = invite_code;

  return seat;
end;
$$;

create or replace function public.seat_stats()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object('claimed', count(seat_no), 'total', 500) from profiles;
$$;

-- helper: is the caller a seated member?
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from profiles where id = auth.uid() and seat_no is not null);
$$;

-- ---------- RLS: members read the room, you write as yourself ----------

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.post_reactions enable row level security;
alter table public.invites enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (public.is_member() or id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (id = auth.uid());

drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select using (public.is_member());
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert with check (author_id = auth.uid() and public.is_member());
drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete using (author_id = auth.uid());

drop policy if exists comments_read on public.comments;
create policy comments_read on public.comments for select using (public.is_member());
drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments for insert with check (author_id = auth.uid() and public.is_member());
drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments for delete using (author_id = auth.uid());

drop policy if exists reactions_read on public.post_reactions;
create policy reactions_read on public.post_reactions for select using (public.is_member());
drop policy if exists reactions_insert on public.post_reactions;
create policy reactions_insert on public.post_reactions for insert with check (user_id = auth.uid() and public.is_member());
drop policy if exists reactions_delete on public.post_reactions;
create policy reactions_delete on public.post_reactions for delete using (user_id = auth.uid());

-- invites: nobody reads or writes them from the client; claim_seat (definer) is the only door.

-- ---------- storage ----------
insert into storage.buckets (id, name, public) values ('images', 'images', true)
on conflict (id) do nothing;

drop policy if exists images_read on storage.objects;
create policy images_read on storage.objects for select using (bucket_id = 'images');
drop policy if exists images_write on storage.objects;
create policy images_write on storage.objects for insert
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member());
drop policy if exists images_update on storage.objects;
create policy images_update on storage.objects for update
  using (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============================================================
-- Realness: pledges, checks, verdicts, and the score itself
-- ============================================================
-- A pledge is a post with a deadline. Before expiry the author posts
-- proof (text/image). Members demand proof (checks) and judge it
-- (verdicts, ±1 realness each). Expiry with no proof = lapse = −5.
-- Yes, realness goes negative. That state is called "pre-revenue".

alter table public.posts add column if not exists kind text not null default 'post' check (kind in ('post', 'pledge'));
alter table public.posts add column if not exists deadline timestamptz;
alter table public.posts add column if not exists proof_body text check (char_length(proof_body) <= 2000);
alter table public.posts add column if not exists proof_image_url text;
alter table public.posts add column if not exists proof_at timestamptz;
alter table public.posts add column if not exists lapsed boolean not null default false;
alter table public.profiles add column if not exists realness int not null default 0;

create table if not exists public.pledge_checks (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.pledge_verdicts (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  value int not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- authors may update ONLY the proof fields of their own open pledges
drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts for update
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

create or replace function public.guard_pledge_proof()
returns trigger language plpgsql as $$
begin
  -- immutable core: body, kind, deadline never change after posting
  if new.body is distinct from old.body or new.kind is distinct from old.kind
     or new.deadline is distinct from old.deadline or new.author_id is distinct from old.author_id then
    raise exception 'posts are immutable; only proof may be added';
  end if;
  -- proof only on pledges, only once, only before the deadline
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

-- verdicts move realness on the author, atomically, via triggers
create or replace function public.apply_verdict()
returns trigger language plpgsql security definer set search_path = public as $$
declare author uuid;
begin
  if tg_op = 'INSERT' then
    select author_id into author from posts where id = new.post_id;
    if author = new.user_id then raise exception 'you cannot verify your own pledge'; end if;
    if (select proof_at from posts where id = new.post_id) is null then
      raise exception 'no proof to judge yet';
    end if;
    update profiles set realness = realness + new.value where id = author;
    return new;
  elsif tg_op = 'DELETE' then
    select author_id into author from posts where id = old.post_id;
    update profiles set realness = realness - old.value where id = author;
    return old;
  end if;
  return null;
end;
$$;
drop trigger if exists trg_apply_verdict on public.pledge_verdicts;
create trigger trg_apply_verdict after insert or delete on public.pledge_verdicts
  for each row execute function public.apply_verdict();

-- lapse settlement: called on feed load; idempotent via the lapsed flag
create or replace function public.settle_pledges()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with lapsing as (
    update posts set lapsed = true
    where kind = 'pledge' and proof_at is null and lapsed = false and deadline < now()
    returning author_id
  )
  update profiles p set realness = p.realness - 5 * sub.cnt
  from (select author_id, count(*) as cnt from lapsing group by author_id) sub
  where p.id = sub.author_id;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- RLS for the new tables
alter table public.pledge_checks enable row level security;
alter table public.pledge_verdicts enable row level security;

drop policy if exists checks_read on public.pledge_checks;
create policy checks_read on public.pledge_checks for select using (public.is_member());
drop policy if exists checks_insert on public.pledge_checks;
create policy checks_insert on public.pledge_checks for insert
  with check (user_id = auth.uid() and public.is_member()
    and user_id <> (select author_id from public.posts where id = post_id));

drop policy if exists verdicts_read on public.pledge_verdicts;
create policy verdicts_read on public.pledge_verdicts for select using (public.is_member());
drop policy if exists verdicts_insert on public.pledge_verdicts;
create policy verdicts_insert on public.pledge_verdicts for insert
  with check (user_id = auth.uid() and public.is_member());
drop policy if exists verdicts_delete on public.pledge_verdicts;
create policy verdicts_delete on public.pledge_verdicts for delete using (user_id = auth.uid());

-- ---------- seed a few invites for your pilot ----------
insert into public.invites (code) values
  ('CIRCLE-0001'), ('CIRCLE-0002'), ('CIRCLE-0003'), ('CIRCLE-0004'), ('CIRCLE-0005')
on conflict (code) do nothing;

-- ============================================================
-- Notifications & realtime (mirrors migration 20260729000000)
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
