-- SavvyScroll — RLS and constraints for likes/saves and comments.
--
-- Run this file in the Supabase SQL editor (or `supabase db push`) once.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- post_interactions: public read (counts), owner-only write, one per type.
-- ---------------------------------------------------------------------------
alter table public.post_interactions enable row level security;

-- Remove accidental duplicate rows before adding the unique index.
with ranked as (
  select
    id,
    row_number() over (
      partition by post_id, user_id, type
      order by created_at nulls last, id
    ) as rn
  from public.post_interactions
)
delete from public.post_interactions p
using ranked r
where p.id = r.id and r.rn > 1;

-- Ensure a unique index on (post_id, user_id, type) without duplicating an existing one.
do $$
begin
  if not exists (
    select 1
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where n.nspname = 'public'
      and i.indrelid = 'public.post_interactions'::regclass
      and i.indisunique
      and i.indnatts = 3
    group by c.relname
    having array_agg(a.attname::text order by a.attnum) = array['post_id', 'user_id', 'type']
  ) then
    create unique index post_interactions_unique_idx
      on public.post_interactions (post_id, user_id, type);
  end if;
end $$;

drop policy if exists "Post interactions are readable by everyone" on public.post_interactions;
create policy "Post interactions are readable by everyone"
  on public.post_interactions for select
  using (true);

drop policy if exists "Users can add their own interactions" on public.post_interactions;
create policy "Users can add their own interactions"
  on public.post_interactions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own interactions" on public.post_interactions;
create policy "Users can update their own interactions"
  on public.post_interactions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove their own interactions" on public.post_interactions;
create policy "Users can remove their own interactions"
  on public.post_interactions for delete
  to authenticated
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- comments: public read, signed-in users post as themselves, owners manage.
-- ---------------------------------------------------------------------------
alter table public.comments enable row level security;

drop policy if exists "Comments are readable by everyone" on public.comments;
create policy "Comments are readable by everyone"
  on public.comments for select
  using (true);

drop policy if exists "Users can add their own comments" on public.comments;
create policy "Users can add their own comments"
  on public.comments for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own comments" on public.comments;
create policy "Users can update their own comments"
  on public.comments for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own comments" on public.comments;
create policy "Users can delete their own comments"
  on public.comments for delete
  to authenticated
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Realtime: live likes/comments updates reach open feeds.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'post_interactions'
  ) then
    alter publication supabase_realtime add table public.post_interactions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comments'
  ) then
    alter publication supabase_realtime add table public.comments;
  end if;
end $$;
