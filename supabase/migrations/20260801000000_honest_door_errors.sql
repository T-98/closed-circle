-- ============================================================
-- The door should say which thing went wrong.
--
-- claim_seat raised one message — 'invite invalid or already used' —
-- for two completely different failures. A member at the door could
-- not tell whether they had a typo, a spent code, or a code that was
-- never loaded into the database. That ambiguity cost us signups.
--
-- Now: three distinct, actionable messages, and the spent case names
-- who spent it, because vouching is on the record anyway.
-- ============================================================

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

  perform pg_advisory_xact_lock(hashtext('closed-circle-seats'));

  -- already seated? idempotent, return their seat
  if exists (select 1 from profiles where id = uid and seat_no is not null) then
    return (select seat_no from profiles where id = uid);
  end if;

  select * into inv from invites where upper(code) = norm;

  if inv is null then
    raise exception 'that code is not in the record. check for a typo, or ask whoever vouched for you to resend it.';
  end if;

  if inv.used_by is not null then
    select p.name into spent_by from profiles p where p.id = inv.used_by;
    raise exception 'that invite was already spent%. one code, one seat, once — ask for a fresh one.',
      case when spent_by is null then '' else ' by ' || spent_by end;
  end if;

  select coalesce(max(seat_no), 0) + 1 into seat from profiles;
  if seat > 500 then raise exception 'all 500 seats are taken. the door is closed.'; end if;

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

-- Let a member sanity-check a code BEFORE they burn a sign-in on it.
-- Returns a status only — never leaks a code that wasn't already known.
create or replace function public.check_invite(invite_code text)
returns text language plpgsql security definer
set search_path = public, extensions, pg_catalog
as $$
declare inv record; norm text := upper(btrim(invite_code));
begin
  select * into inv from invites where upper(code) = norm;
  if inv is null then return 'unknown'; end if;
  if inv.used_by is not null then return 'spent'; end if;
  return 'open';
end;
$$;

notify pgrst, 'reload schema';
