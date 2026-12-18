-- SavvyScroll — allow the "save" interaction type used by the Saved Library.
--
-- The original table check constraint only allowed 'like' and 'bookmark',
-- which made every "Save" click fail with HTTP 400 / check constraint
-- "post_interactions_type_check". Keep 'bookmark' for backwards compatibility
-- and add 'save'. Idempotent: safe to re-run.

alter table public.post_interactions
  drop constraint if exists post_interactions_type_check;

alter table public.post_interactions
  add constraint post_interactions_type_check
  check (type in ('like', 'save', 'bookmark'));
