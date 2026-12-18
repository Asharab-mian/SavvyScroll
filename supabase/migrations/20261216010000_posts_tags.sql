-- SavvyScroll — Add category and tags columns to posts for Knowledge Threads.
-- Idempotent: safe to re-run.

alter table public.posts
  add column if not exists category text;

alter table public.posts
  add column if not exists tags text[] default '{}';

-- Index for efficient tag search
create index if not exists posts_tags_idx on public.posts using gin (tags);
