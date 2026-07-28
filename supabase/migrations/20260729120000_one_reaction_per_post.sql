-- ============================================================
-- One reaction per member per post. No engagement farming —
-- your reaction is a position, not a volume knob.
-- Keeps each member's newest reaction; drops the rest.
-- ============================================================

delete from public.post_reactions a
using public.post_reactions b
where a.post_id = b.post_id and a.user_id = b.user_id
  and (a.created_at < b.created_at
       or (a.created_at = b.created_at and a.kind < b.kind));

alter table public.post_reactions drop constraint if exists post_reactions_pkey;
alter table public.post_reactions add primary key (post_id, user_id);

notify pgrst, 'reload schema';
