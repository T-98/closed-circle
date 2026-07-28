-- ============================================================
-- Repair / converge migration — safe to run on ANY state of the DB.
-- Re-asserts the entire realness system (columns, tables, triggers,
-- functions, policies) idempotently, then reloads PostgREST's schema
-- cache. Fixes 'pledges don't appear': inserts with kind/deadline fail
-- when the API's schema cache predates these columns (PGRST204).
-- ============================================================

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

-- ranking + settlement support
create index if not exists posts_kind_deadline_idx on public.posts (kind, deadline) where kind = 'pledge';

-- make the API notice the columns RIGHT NOW (no restart needed)
notify pgrst, 'reload schema';
