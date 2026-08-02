-- ============================================================
-- settle_pledges has never actually run in production.
--
-- Calling the RPC directly against the live database returns:
--
--     21000: DELETE requires a WHERE clause
--
-- That is pg_safeupdate, which Supabase enables on the anon and
-- authenticated roles. It is a session GUC, so SECURITY DEFINER does not
-- exempt a function from it — the check follows the CALLER's role, not
-- the owner's. Two statements in settle_pledges are bare:
--
--     delete from _lapsed;
--     delete from _concluded;
--
-- ...clearing the temp tables between passes. Both abort the function.
--
-- This is NOT new. The same bare `delete from _lapsed;` has been in
-- settle_pledges since 20260729000000_checks_notifications.sql, which
-- means lapse settlement has been failing since the day it shipped:
-- pledges have never lapsed and no realness has ever drained. It was
-- invisible because lib/data.ts calls the RPC fire-and-forget —
--
--     await supabase().rpc('settle_pledges').then(() => undefined, () => undefined);
--
-- — deliberately swallowing the error so a member with no permission to
-- settle still gets a feed. That is the right call for a feed load and
-- the wrong one for ever finding out the settlement engine is dead.
--
-- The fix is one clause on each delete. Kept as `delete ... where true`
-- rather than dropping the statements: with `on commit drop` the temp
-- tables are fresh per transaction, but a second call to settle_pledges
-- inside ONE transaction would otherwise double-count the previous
-- pass's rows, and that is exactly the kind of thing a future caller
-- gets wrong.
--
-- Idempotent; safe to re-run.
-- ============================================================

create or replace function public.settle_pledges()
returns int language plpgsql security definer set search_path = public as $$
declare n_lapsed int := 0; n_concluded int := 0;
begin
  perform set_config('closed_circle.settling', 'on', true);

  create temp table if not exists _lapsed (id uuid, author_id uuid) on commit drop;
  -- `where true`: pg_safeupdate blocks an unqualified delete, and it applies
  -- inside a definer function because it follows the calling role.
  delete from _lapsed where true;

  -- (a) the drain: overdue, nothing shown. A lapse is also a conclusion.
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

  perform notify(l.author_id, l.author_id, 'lapse', l.id) from _lapsed l;
  perform notify(c.user_id, l.author_id, 'proof', l.id, 'lapsed')
  from _lapsed l join pledge_checks c on c.post_id = l.id;

  -- (b) the conclusion: overdue, proof shown. Sum the tally, apply once.
  create temp table if not exists _concluded (id uuid, author_id uuid, delta int) on commit drop;
  delete from _concluded where true;

  with concluding as (
    update posts p set settled_at = now(),
      settled_delta = coalesce((select sum(v.value) from pledge_verdicts v where v.post_id = p.id), 0)
    where p.kind = 'pledge' and p.proof_at is not null and p.settled_at is null
      and p.deadline < now()
    returning p.id, p.author_id, p.settled_delta
  )
  insert into _concluded select id, author_id, settled_delta from concluding;
  select count(*) into n_concluded from _concluded;

  update profiles pr set realness = pr.realness + sub.total
  from (select author_id, sum(delta) as total from _concluded group by author_id) sub
  where pr.id = sub.author_id;

  -- notify() refuses self-notification unless the kind is whitelisted, so
  -- 'settled' is inserted directly — it is always news for the author.
  insert into notifications (user_id, actor_id, kind, post_id, meta)
  select c.author_id, c.author_id, 'settled', c.id, c.delta::text from _concluded c;

  return n_lapsed + n_concluded;
end;
$$;

notify pgrst, 'reload schema';
