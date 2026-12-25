-- Product analytics events (onboarding funnel + page behavior) — anonymous.
-- No PII: a random per-tab session id, event name, and coarse properties only.
-- Inserts are open to anon visitors; reads are admin-only.

create table if not exists public.product_events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  event_type text not null,
  -- 'specialist' | 'consumer' when the flow is known; null for plain page views.
  user_type text,
  -- Anonymous per-tab session id (random uuid in sessionStorage; no account linkage).
  session_id text not null,
  path text,
  step_id text,
  step_index integer,
  -- time_on_page (page_exit) or time_spent_on_step (onboarding_step_completed), seconds.
  duration_seconds numeric,
  utm_source text,
  utm_campaign text
);

create index if not exists product_events_occurred_at_idx
  on public.product_events (occurred_at desc);
create index if not exists product_events_event_type_idx
  on public.product_events (event_type, occurred_at desc);
create index if not exists product_events_session_idx
  on public.product_events (session_id);

alter table public.product_events enable row level security;

-- Anyone may record an event, restricted to the known event vocabulary
-- with basic size limits to deter abuse.
drop policy if exists "product_events_insert_any" on public.product_events;
create policy "product_events_insert_any"
on public.product_events for insert
to anon, authenticated
with check (
  event_type in (
    'page_view',
    'page_exit',
    'onboarding_started',
    'onboarding_step_viewed',
    'onboarding_step_completed',
    'onboarding_completed',
    'profile_published',
    'signup_completed'
  )
  and (user_type is null or user_type in ('specialist', 'consumer'))
  and char_length(session_id) between 8 and 100
  and (path is null or char_length(path) <= 300)
  and (step_id is null or char_length(step_id) <= 80)
  and (step_index is null or step_index between 0 and 100)
  and (duration_seconds is null or duration_seconds between 0 and 86400)
  and (utm_source is null or char_length(utm_source) <= 100)
  and (utm_campaign is null or char_length(utm_campaign) <= 150)
);

-- Only platform admins can read event data.
drop policy if exists "product_events_select_admin" on public.product_events;
create policy "product_events_select_admin"
on public.product_events for select
to authenticated
using (public.is_admin());

drop policy if exists "product_events_delete_admin" on public.product_events;
create policy "product_events_delete_admin"
on public.product_events for delete
to authenticated
using (public.is_admin());

grant insert on table public.product_events to anon, authenticated;
grant select, delete on table public.product_events to authenticated;
grant all on table public.product_events to service_role;
