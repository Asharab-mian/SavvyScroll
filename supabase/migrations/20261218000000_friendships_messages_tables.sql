-- SavvyScroll friendships and direct messages tables.
--
-- The tables already exist in the linked project (the generated Supabase
-- types include them), but this migration makes them reproducible:
-- running it is safe if the tables are already present.
--
-- friendships: user_id (the requester), friend_id (the addressee),
-- status ('pending' | 'accepted' | 'rejected').

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);

create unique index if not exists friendships_user_id_friend_id_idx
  on public.friendships (user_id, friend_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  content text not null,
  created_at timestamptz not null default now(),
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade
);

create index if not exists messages_receiver_id_idx on public.messages (receiver_id, created_at);
create index if not exists messages_sender_id_idx on public.messages (sender_id, created_at);
