-- ============================================================
-- Fix: "function gen_random_bytes(integer) does not exist"
--
-- On Supabase, pgcrypto is installed into the `extensions` schema,
-- not `public`. gen_invite_code() inherited a search_path pinned to
-- `public` (set by its security-definer caller), so gen_random_bytes
-- was off the path and Postgres reported it as nonexistent — at call
-- time, not at migration time, which is why `db push` looked clean.
--
-- Two belts:
--   1. the function now carries its own search_path including
--      `extensions`, so it resolves pgcrypto wherever Supabase put it;
--   2. if pgcrypto is genuinely absent, it falls back to
--      gen_random_uuid(), which lives in pg_catalog on PG13+ and is
--      backed by the same CSPRNG. Entropy stays well above what a
--      500-seat invite list needs.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

create or replace function public.gen_invite_code()
returns text
language plpgsql
volatile
set search_path = public, extensions, pg_catalog
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';  -- Crockford base32
  raw bytea;
  body text := '';
  i int;
begin
  begin
    raw := gen_random_bytes(12);
  exception when undefined_function then
    -- pgcrypto unreachable: 16 CSPRNG bytes from a v4 UUID, take 12
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  end;

  for i in 0..11 loop
    body := body || substr(alphabet, (get_byte(raw, i) % 32) + 1, 1);
  end loop;

  return 'CIRCLE-' || substr(body, 1, 4) || '-' || substr(body, 5, 4) || '-' || substr(body, 9, 4);
end;
$$;

-- the minter keeps its own hardened path; it only ever calls the
-- schema-qualified generator above.
create or replace function public.mint_invite()
returns text
language plpgsql
security definer
set search_path = public, extensions, pg_catalog
as $$
declare
  me uuid := auth.uid();
  existing text;
  fresh text;
begin
  if me is null then raise exception 'not signed in'; end if;
  if not public.is_member() then raise exception 'take your seat before you hold the door for someone'; end if;

  select i.code into existing from invites i where i.created_by = me limit 1;
  if existing is not null then return existing; end if;

  loop
    fresh := public.gen_invite_code();
    begin
      insert into invites (code, created_by) values (fresh, me);
      return fresh;
    exception when unique_violation then
      select i.code into existing from invites i where i.created_by = me limit 1;
      if existing is not null then return existing; end if;
    end;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
