-- ============================================================
-- The batch_id revoke in 20260807000000 only covered half the doors.
--
-- It said:
--
--     revoke select on public.mention_blasts from authenticated;
--     grant  select (id, author_id, source, source_id, post_id,
--                    recipients, created_at) on public.mention_blasts
--                    to authenticated;
--
-- ...and `anon` was never mentioned. Supabase grants both anon and
-- authenticated on tables in `public`, so the column was still readable:
--
--     GET /rest/v1/mention_blasts?select=batch_id   ->   200
--
-- A column-privilege violation is raised BEFORE row-level security is
-- consulted, which is what makes that 200 meaningful rather than just an
-- empty result — the empty array was RLS declining to show rows to a
-- non-member, but the column itself had been permitted.
--
-- batch_id is the argument the push edge function takes to fan a broadcast
-- at every member's devices, so it is a capability rather than a fact about
-- the room. The function now demands the service-role key, so a leaked
-- batch_id is inert on its own; this is the second lock, because one lock
-- on a 499-device amplifier is not enough.
--
-- Deliberately NOT extended to notifications.batch_id, even though that is
-- the same value reaching the same people: lib/data.ts reads notifications
-- with `select('*, actor:profiles!actor_id(*), post:posts(body)')`, and
-- PostgREST expands `*` against the columns the role may read — revoke one
-- and the whole notifications page starts failing with 42501. Breaking the
-- inbox to remove a token that is already inert would be a bad trade.
--
-- Idempotent; safe to re-run.
-- ============================================================

revoke select on public.mention_blasts from anon, authenticated;

-- Everything except batch_id. "Who called the room, and when, and how many
-- heard it" stays legible to members — nothing reads it today, but a
-- who-summoned-the-room view is a reasonable thing to build later, and it
-- should not need a migration to become possible.
grant select (id, author_id, source, source_id, post_id, recipients, created_at)
  on public.mention_blasts to anon, authenticated;

notify pgrst, 'reload schema';
