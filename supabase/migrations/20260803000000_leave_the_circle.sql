-- ============================================================
-- Leaving: full erase, and the seat goes back in the pool.
--
-- Both app stores require in-app account deletion, and the decision here
-- was the maximal reading of it: everything the member wrote is removed,
-- not anonymised, and the seat they occupied becomes claimable again.
--
-- Three things had to be fixed for that to actually be true:
--
--  1. `invites` was the only table without ON DELETE CASCADE, so a delete
--     would simply fail on a foreign key. It is handled explicitly below,
--     and deliberately NOT by dropping the rows — see the notes inline.
--  2. claim_seat handed out max(seat_no) + 1, so a vacated seat left a
--     permanent hole and the counter walked past 500. It now takes the
--     lowest free seat, which is what "returns to the pool" has to mean.
--  3. an invite whose used_by was cleared would have read as unspent and
--     become reusable. Spent is now determined by used_at, which nothing
--     ever clears.
--
-- Known consequence, stated plainly rather than hidden: a member sitting
-- on a bad record can leave and, given a fresh invite from someone, come
-- back at 0. Erasure and a permanent record are not compatible, and the
-- choice made here was erasure.
-- ============================================================

-- ---------- 1. spent means spent, even with no name attached ----------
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

  if exists (select 1 from profiles where id = uid and seat_no is not null) then
    return (select seat_no from profiles where id = uid);
  end if;

  select * into inv from invites where upper(code) = norm;

  if inv is null then
    raise exception 'that code is not in the record. check for a typo, or ask whoever vouched for you to resend it.';
  end if;

  -- used_at, not used_by: a member who left takes their id off this row,
  -- and the code must stay dead regardless.
  if inv.used_at is not null then
    select p.name into spent_by from profiles p where p.id = inv.used_by;
    raise exception 'that invite was already spent%. one code, one seat, once — ask for a fresh one.',
      case when spent_by is null then '' else ' by ' || spent_by end;
  end if;

  -- lowest free seat, so a seat given back is a seat someone else can take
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

-- ---------- 2. the door ----------
create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_catalog
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;

  -- The invite this member spent. The row survives with used_at intact so the
  -- code can never be redeemed twice, but their id comes off it. Deleting the
  -- row outright would silently hand their voucher a second invite, and the
  -- one-invite-per-member rule outranks tidiness.
  update invites set used_by = null where used_by = me;

  -- The invite this member minted. Never spent means the code leaves with
  -- them; already spent means someone is in the room through that row, so it
  -- stays and only the vouching identity is cleared.
  delete from invites where created_by = me and used_at is null;
  update invites set created_by = null where created_by = me;

  -- Uploaded avatars and proof images.
  -- Note: this removes the object records. Blobs already written to storage
  -- should be swept separately if your bucket does not clean up on delete.
  begin
    delete from storage.objects where owner = me;
  exception when undefined_table or insufficient_privilege then
    null;  -- storage not present in this environment
  end;

  -- Everything else hangs off profiles, and profiles hangs off auth.users,
  -- all of it ON DELETE CASCADE: posts, comments, reactions, checks,
  -- verdicts, notifications on both sides, push subscriptions. One delete
  -- takes the whole trace, and the seat_no goes with the profile row.
  delete from auth.users where id = me;
end;
$$;

revoke all on function public.delete_account() from anon;
grant execute on function public.delete_account() to authenticated;

notify pgrst, 'reload schema';
