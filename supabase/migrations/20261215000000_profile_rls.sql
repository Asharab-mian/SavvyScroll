-- SavvyScroll — profile, thread, friendship, messaging and avatar RLS.
--
-- This project is managed through Lovable Cloud, so these statements are not
-- applied automatically by the app. Run this file in the Supabase SQL editor
-- (or `supabase db push`) once to harden the profile experience.
--
-- Everything here is idempotent: policies are dropped before being recreated
-- and realtime tables are only added when missing.

-- ---------------------------------------------------------------------------
-- Profiles: public read, owner-only write.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

drop policy if exists "Profiles are readable by everyone" on public.profiles;
create policy "Profiles are readable by everyone"
  on public.profiles for select
  using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- Posts: approved threads are public, authors see and manage their own.
-- ---------------------------------------------------------------------------
alter table public.posts enable row level security;

drop policy if exists "Approved threads are readable" on public.posts;
create policy "Approved threads are readable"
  on public.posts for select
  using (is_approved = true or auth.uid() = author_id);

drop policy if exists "Authors can create threads" on public.posts;
create policy "Authors can create threads"
  on public.posts for insert
  with check (auth.uid() = author_id);

drop policy if exists "Authors can update their threads" on public.posts;
create policy "Authors can update their threads"
  on public.posts for update
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

drop policy if exists "Authors can delete their threads" on public.posts;
create policy "Authors can delete their threads"
  on public.posts for delete
  using (auth.uid() = author_id);

-- ---------------------------------------------------------------------------
-- Friendships: counts are public, requests are participant-only.
-- ---------------------------------------------------------------------------
alter table public.friendships enable row level security;

drop policy if exists "Friendships are readable for counts" on public.friendships;
create policy "Friendships are readable for counts"
  on public.friendships for select
  using (
    status = 'accepted'
    or auth.uid() = user_id
    or auth.uid() = friend_id
  );

drop policy if exists "Users can send their own friend requests" on public.friendships;
create policy "Users can send their own friend requests"
  on public.friendships for insert
  with check (auth.uid() = user_id);

drop policy if exists "Participants can answer friend requests" on public.friendships;
create policy "Participants can answer friend requests"
  on public.friendships for update
  using (auth.uid() = user_id or auth.uid() = friend_id)
  with check (auth.uid() = user_id or auth.uid() = friend_id);

drop policy if exists "Participants can remove friendships" on public.friendships;
create policy "Participants can remove friendships"
  on public.friendships for delete
  using (auth.uid() = user_id or auth.uid() = friend_id);

-- ---------------------------------------------------------------------------
-- Messages: only the two people in a conversation can read or send.
-- ---------------------------------------------------------------------------
alter table public.messages enable row level security;

drop policy if exists "Participants can read messages" on public.messages;
create policy "Participants can read messages"
  on public.messages for select
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "Learners can send messages" on public.messages;
create policy "Learners can send messages"
  on public.messages for insert
  with check (auth.uid() = sender_id);

drop policy if exists "Senders can delete their messages" on public.messages;
create policy "Senders can delete their messages"
  on public.messages for delete
  using (auth.uid() = sender_id);

-- ---------------------------------------------------------------------------
-- Storage: public image reads, owner-only writes inside a user folder.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('knowledge-images', 'knowledge-images', true)
on conflict (id) do nothing;

drop policy if exists "SavvyScroll images are publicly readable" on storage.objects;
create policy "SavvyScroll images are publicly readable"
  on storage.objects for select
  using (bucket_id in ('avatars', 'knowledge-images'));

drop policy if exists "Learners can upload their own images" on storage.objects;
create policy "Learners can upload their own images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('avatars', 'knowledge-images')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Learners can update their own images" on storage.objects;
create policy "Learners can update their own images"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('avatars', 'knowledge-images')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Learners can delete their own images" on storage.objects;
create policy "Learners can delete their own images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('avatars', 'knowledge-images')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- Realtime: profile edits and new threads/DMs reach open clients instantly.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'posts'
  ) then
    alter publication supabase_realtime add table public.posts;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
