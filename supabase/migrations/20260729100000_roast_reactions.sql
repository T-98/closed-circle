-- ============================================================
-- The roast reactions: cap, cope, cooked.
-- Friends don't only clap. Idempotent — safe to re-run.
-- ============================================================
alter table public.post_reactions drop constraint if exists post_reactions_kind_check;
alter table public.post_reactions add constraint post_reactions_kind_check
  check (kind in ('respect', 'real', 'felt', 'ship', 'cap', 'cope', 'cooked'));

notify pgrst, 'reload schema';
