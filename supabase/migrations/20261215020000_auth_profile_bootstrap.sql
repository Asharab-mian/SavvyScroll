-- SavvyScroll — auth profile bootstrap.
--
-- Makes the sign-up trigger persist every field the sign-up form collects
-- (full name, display name, avatar, and the learner's main study interests)
-- and keeps `updated_at` accurate. Idempotent: safe to re-run.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_full_name text;
  v_display_name text;
  v_avatar_url text;
  v_bio text;
  v_interests text[] := '{}';
begin
  v_full_name := coalesce(
    nullif(trim(meta ->> 'full_name'), ''),
    nullif(trim(meta ->> 'name'), '')
  );

  v_display_name := coalesce(
    nullif(trim(meta ->> 'display_name'), ''),
    v_full_name,
    nullif(split_part(coalesce(new.email, ''), '@', 1), '')
  );

  v_avatar_url := coalesce(
    nullif(trim(meta ->> 'avatar_url'), ''),
    nullif(trim(meta ->> 'picture'), '')
  );

  v_bio := nullif(trim(meta ->> 'bio'), '');

  if jsonb_typeof(meta -> 'study_interests') = 'array' then
    select coalesce(array_agg(value), '{}')
      into v_interests
    from (
      select value
      from jsonb_array_elements_text(meta -> 'study_interests') with ordinality as t(value, ord)
      where value in (
        'Math', 'Science', 'Books', 'Programming', 'History',
        'Languages', 'Arts', 'Business', 'Technology', 'Philosophy'
      )
      order by ord
      limit 3
    ) picked;
  end if;

  insert into public.profiles (
    id,
    username,
    full_name,
    display_name,
    avatar_url,
    bio,
    current_study_topic,
    study_interests,
    is_ai_bot,
    last_seen,
    created_at,
    updated_at
  ) values (
    new.id,
    null,
    v_full_name,
    v_display_name,
    v_avatar_url,
    v_bio,
    null,
    coalesce(v_interests, '{}'),
    false,
    now(),
    now(),
    now()
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_profiles_updated_at();

create index if not exists profiles_last_seen_idx
  on public.profiles (last_seen desc);
