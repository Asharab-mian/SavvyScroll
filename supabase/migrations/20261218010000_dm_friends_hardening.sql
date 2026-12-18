-- SavvyScroll — direct messaging and friendship hardening.
--
-- Run this file in the Supabase SQL editor (or `supabase db push`) once.
-- It is idempotent and safe to re-run.
--
-- Column mapping note: the live `friendships` table uses `user_id` for the
-- requester and `friend_id` for the addressee. The public API and UI expose
-- the same concept as "requester" and "addressee".

-- ---------------------------------------------------------------------------
-- Tables (already created by 20261218000000_friendships_messages_tables.sql,
-- repeated here so this migration can also be applied on a fresh project).
-- ---------------------------------------------------------------------------
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  content text not null,
  created_at timestamptz not null default now(),
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Data integrity. Constraints are added as NOT VALID so pre-existing rows do
-- not block the migration; every new insert/update is still checked.
-- ---------------------------------------------------------------------------
alter table public.friendships
  drop constraint if exists friendships_not_self_check;
alter table public.friendships
  add constraint friendships_not_self_check
  check (user_id <> friend_id) not valid;

alter table public.messages
  drop constraint if exists messages_not_self_check;
alter table public.messages
  add constraint messages_not_self_check
  check (sender_id <> receiver_id) not valid;

alter table public.messages
  drop constraint if exists messages_content_length_check;
alter table public.messages
  add constraint messages_content_length_check
  check (char_length(btrim(content)) between 1 and 2000) not valid;

-- Prevent A → B and B → A duplicates, which would create two conversations
-- and two pending requests for the same pair of learners.
create or replace function public.enforce_friendship_pair()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.friendships f
    where f.id <> new.id
      and (
        (f.user_id = new.user_id and f.friend_id = new.friend_id)
        or (f.user_id = new.friend_id and f.friend_id = new.user_id)
      )
  ) then
    raise exception 'A friendship or request already exists between these learners'
      using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists friendships_enforce_pair on public.friendships;
create trigger friendships_enforce_pair
  before insert or update of user_id, friend_id on public.friendships
  for each row execute function public.enforce_friendship_pair();

-- Participants of a request must never change; only the status may change.
create or replace function public.lock_friendship_participants()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id <> old.user_id or new.friend_id <> old.friend_id then
    raise exception 'Friendship participants cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists friendships_lock_participants on public.friendships;
create trigger friendships_lock_participants
  before update of user_id, friend_id on public.friendships
  for each row execute function public.lock_friendship_participants();

-- ---------------------------------------------------------------------------
-- Indexes used by the inbox, conversation history and friend lists.
-- ---------------------------------------------------------------------------
create index if not exists messages_sender_receiver_created_idx
  on public.messages (sender_id, receiver_id, created_at desc);

create index if not exists messages_receiver_sender_created_idx
  on public.messages (receiver_id, sender_id, created_at desc);

create index if not exists friendships_status_idx
  on public.friendships (status, user_id, friend_id);

create unique index if not exists friendships_user_id_friend_id_idx
  on public.friendships (user_id, friend_id);

-- ---------------------------------------------------------------------------
-- Friendships RLS.
--   * accepted friendships are readable by everyone (needed for mutual
--     friend counts on public profiles)
--   * pending/rejected rows are readable only by the two participants
--   * a learner can only send requests as themselves
--   * only the addressee can accept/reject a pending request
--   * a requester can re-open their own rejected request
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
  to authenticated
  with check (auth.uid() = user_id and user_id <> friend_id and status = 'pending');

drop policy if exists "Participants can answer friend requests" on public.friendships;
create policy "Participants can answer friend requests"
  on public.friendships for update
  to authenticated
  using (
    (auth.uid() = friend_id and status = 'pending')
    or (auth.uid() = user_id and status = 'rejected')
  )
  with check (
    (auth.uid() = friend_id and status in ('accepted', 'rejected'))
    or (auth.uid() = user_id and status = 'pending')
  );

drop policy if exists "Participants can remove friendships" on public.friendships;
create policy "Participants can remove friendships"
  on public.friendships for delete
  to authenticated
  using (auth.uid() = user_id or auth.uid() = friend_id);

-- ---------------------------------------------------------------------------
-- Messages RLS.
--   * only the sender and receiver can read a message
--   * a learner can only send as themselves, to someone else
--   * messages are immutable (no update policy)
--   * senders can delete their own messages
-- ---------------------------------------------------------------------------
alter table public.messages enable row level security;

drop policy if exists "Participants can read messages" on public.messages;
create policy "Participants can read messages"
  on public.messages for select
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "Learners can send messages" on public.messages;
create policy "Learners can send messages"
  on public.messages for insert
  to authenticated
  with check (
    auth.uid() = sender_id
    and sender_id <> receiver_id
    and char_length(btrim(content)) between 1 and 2000
  );

drop policy if exists "Senders can delete their messages" on public.messages;
create policy "Senders can delete their messages"
  on public.messages for delete
  to authenticated
  using (auth.uid() = sender_id);

-- ---------------------------------------------------------------------------
-- Realtime: new messages and friend requests reach open clients instantly.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships'
  ) then
    alter publication supabase_realtime add table public.friendships;
  end if;
end $$;
