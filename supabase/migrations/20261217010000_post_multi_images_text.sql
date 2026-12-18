-- SavvyScroll — Multi-image and text-only Knowledge Threads.
-- Idempotent: safe to re-run.

-- Text-only posts have no picture, so image_url must be optional.
alter table public.posts
  alter column image_url drop not null;

-- A thread can include several pictures. image_url keeps the first picture
-- for backward compatibility, while image_urls stores every picture.
alter table public.posts
  add column if not exists image_urls text[] not null default '{}';

-- Backfill existing single-image posts into the new array column.
update public.posts
set image_urls = array[image_url]
where image_url is not null
  and (image_urls is null or cardinality(image_urls) = 0);
