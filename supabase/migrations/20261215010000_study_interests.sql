-- SavvyScroll — study interests picked at sign-up and editable on the profile.
--
-- Run this file in the Supabase SQL editor (or `supabase db push`) once.
-- Idempotent: safe to re-run.

alter table public.profiles
  add column if not exists study_interests text[] not null default '{}';

comment on column public.profiles.study_interests is
  'Main study subjects chosen by the learner (Math, Science, Books, Programming, History, ...).';
