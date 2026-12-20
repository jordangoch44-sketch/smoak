-- First-touch / last-touch campaign attribution captured at sign-up.
-- Nullable so organic visits store nulls. Safe to re-run.

alter table public.profiles
  add column if not exists first_utm_source text,
  add column if not exists first_utm_medium text,
  add column if not exists first_utm_campaign text,
  add column if not exists first_utm_content text,
  add column if not exists first_utm_term text,
  add column if not exists last_utm_source text,
  add column if not exists last_utm_medium text,
  add column if not exists last_utm_campaign text,
  add column if not exists last_utm_content text,
  add column if not exists last_utm_term text,
  add column if not exists first_fbclid text,
  add column if not exists last_fbclid text,
  add column if not exists first_seen_at timestamptz;

comment on column public.profiles.first_utm_source is
  'First-touch utm_source captured before sign-up. Never overwritten.';
comment on column public.profiles.last_utm_source is
  'Last-touch utm_source from the most recent tagged visit before sign-up.';
comment on column public.profiles.first_fbclid is
  'First-touch Meta click id (fbclid). Never overwritten.';
comment on column public.profiles.last_fbclid is
  'Last-touch Meta click id (fbclid).';
comment on column public.profiles.first_seen_at is
  'When this browser first landed on SMOAC (attribution capture).';
