-- ============================================================
-- One invite per member. Ever.
--
-- Every seated founder can mint exactly ONE code, hand it to one
-- person, and that vouch goes on the record next to their name.
-- Enforced by a partial unique index on created_by, not by app code.
--
-- Codes are CSPRNG bytes (pgcrypto) rendered in Crockford base32 —
-- no I/L/O/U, so nothing is misread over a phone call. 12 chars of a
-- 32-symbol alphabet = 60 bits of entropy. 256 is divisible by 32, so
-- the byte→symbol mapping carries no modulo bias. They are not
-- derivable from a seat number, a member id, a timestamp, or each
-- other; the only way to hold one is to be given one.
-- ============================================================

create extension if not exists pgcrypto;

create or replace function public.gen_invite_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';  -- Crockford base32
  raw bytea := gen_random_bytes(12);
  body text := '';
  i int;
begin
  for i in 0..11 loop
    body := body || substr(alphabet, (get_byte(raw, i) % 32) + 1, 1);
  end loop;
  return 'CIRCLE-' || substr(body, 1, 4) || '-' || substr(body, 5, 4) || '-' || substr(body, 9, 4);
end; $$;

-- the hard rule: at most one invite per member
create unique index if not exists invites_one_per_member
  on public.invites (created_by) where created_by is not null;

-- mint (or return) my one invite
create or replace function public.mint_invite()
returns text language plpgsql security definer set search_path = public as $$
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
    fresh := gen_invite_code();
    begin
      insert into invites (code, created_by) values (fresh, me);
      return fresh;
    exception when unique_violation then
      -- either a 1-in-2^60 code collision, or this member raced themselves
      select i.code into existing from invites i where i.created_by = me limit 1;
      if existing is not null then return existing; end if;
      -- otherwise loop and draw again
    end;
  end loop;
end; $$;

-- read my invite and who spent it
create or replace function public.my_invite()
returns table (code text, used_at timestamptz, used_by_name text, used_by_handle text)
language sql stable security definer set search_path = public as $$
  select i.code, i.used_at, p.name, p.handle
  from public.invites i
  left join public.profiles p on p.id = i.used_by
  where i.created_by = auth.uid()
  limit 1;
$$;

-- who vouched for a member (the record cuts both ways)
create or replace function public.voucher_of(member uuid)
returns table (name text, handle text)
language sql stable security definer set search_path = public as $$
  select p.name, p.handle
  from public.invites i
  join public.profiles p on p.id = i.created_by
  where i.used_by = member
  limit 1;
$$;

-- forgiving code entry: case and stray spaces should not cost someone a seat
create or replace function public.claim_seat(invite_code text, wanted_handle text, wanted_name text)
returns int language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  seat int;
  final_handle text := wanted_handle;
  norm text := upper(btrim(invite_code));
begin
  if uid is null then raise exception 'not signed in'; end if;

  perform pg_advisory_xact_lock(hashtext('closed-circle-seats'));

  if exists (select 1 from profiles where id = uid and seat_no is not null) then
    return (select seat_no from profiles where id = uid);
  end if;

  if not exists (select 1 from invites where upper(code) = norm and used_by is null) then
    raise exception 'invite invalid or already used';
  end if;

  select coalesce(max(seat_no), 0) + 1 into seat from profiles;
  if seat > 500 then raise exception 'all 500 seats are taken'; end if;

  if exists (select 1 from profiles where handle = final_handle) then
    final_handle := final_handle || '-' || seat::text;
  end if;

  insert into profiles (id, handle, name, seat_no)
  values (uid, final_handle, wanted_name, seat)
  on conflict (id) do update set handle = excluded.handle, name = excluded.name, seat_no = excluded.seat_no;

  update invites set used_by = uid, used_at = now() where upper(code) = norm;

  return seat;
end; $$;

notify pgrst, 'reload schema';
