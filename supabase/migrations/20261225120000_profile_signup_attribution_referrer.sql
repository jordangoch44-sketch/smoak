-- First-touch referrer / landing page captured at sign-up.
-- Nullable so organic/direct visits store nulls. Safe to re-run.

alter table public.profiles
  add column if not exists first_referrer text,
  add column if not exists first_landing_page text;

comment on column public.profiles.first_referrer is
  'First-touch document.referrer captured before sign-up. Never overwritten.';
comment on column public.profiles.first_landing_page is
  'First-touch landing page path captured before sign-up. Never overwritten.';
