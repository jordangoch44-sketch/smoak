-- Allow specialist recruiting landing events on product_events.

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
    'signup_completed',
    'specialist_landing_view',
    'specialist_landing_cta_click'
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
