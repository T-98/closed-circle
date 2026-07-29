-- ============================================================
-- Web push: the only channel that reaches a locked phone.
--
-- Supabase Realtime is a websocket. It dies with the tab, which means
-- every notification we already generate is invisible at exactly the
-- moment it matters most: the two hours before a clock runs out.
--
-- Nothing new is generated here. The six existing triggers all funnel
-- into public.notify(), which writes one row into notifications. We
-- hang one more trigger off that table and fan the row out to whatever
-- devices the member has attached. One source of truth, two transports.
-- ============================================================

create extension if not exists pg_net;

-- ---------- where the edge function lives ----------
-- Kept out of `public` so PostgREST never exposes the service key.
create schema if not exists private;
revoke all on schema private from anon, authenticated;

create table if not exists private.push_config (
  id            int primary key default 1 check (id = 1),
  function_url  text not null,
  service_key   text not null
);
revoke all on private.push_config from anon, authenticated;

-- ---------- attached devices ----------
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth_key    text not null,
  ua          text,
  created_at  timestamptz not null default now(),
  failed_at   timestamptz            -- set when the push service says it is gone
);

create index if not exists push_subs_user on public.push_subscriptions (user_id) where failed_at is null;

alter table public.push_subscriptions enable row level security;

drop policy if exists push_own_read on public.push_subscriptions;
create policy push_own_read on public.push_subscriptions
  for select using (user_id = auth.uid());

drop policy if exists push_own_delete on public.push_subscriptions;
create policy push_own_delete on public.push_subscriptions
  for delete using (user_id = auth.uid());
-- no insert policy: the RPC below is the only writer

-- ---------- attach / detach ----------
create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_ua text default null
) returns void
language plpgsql security definer set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;

  insert into push_subscriptions (user_id, endpoint, p256dh, auth_key, ua)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, p_ua)
  on conflict (endpoint) do update
    set user_id  = excluded.user_id,
        p256dh   = excluded.p256dh,
        auth_key = excluded.auth_key,
        ua       = excluded.ua,
        failed_at = null;
end;
$$;

create or replace function public.drop_push_subscription(p_endpoint text)
returns void
language plpgsql security definer set search_path = public, pg_catalog
as $$
begin
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
end;
$$;

-- ---------- fan-out ----------
-- Fire-and-forget over pg_net so a slow push service can never hold open
-- the transaction that wrote the notification. If push_config is empty
-- the app simply behaves as it does today: websocket only, no error.
create or replace function public.push_fanout()
returns trigger
language plpgsql security definer set search_path = public, private, extensions, pg_catalog
as $$
declare cfg private.push_config;
begin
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

notify pgrst, 'reload schema';
