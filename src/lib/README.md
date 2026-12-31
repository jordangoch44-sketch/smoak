# `src/lib` — service layout

Logical grouping for navigation (files stay at current paths until a dedicated migration).

## Application submission (Join Now)

- `applications/client-applications-db.ts`, `applications/specialist-applications-db.ts` — Supabase CRUD (Phase 3b)
- `client-application-storage.ts` / `specialist-application-storage.ts` — hydrate + dual-write
- `client-application-submit.ts`, `specialist-application-submit.ts`
- `specialist-application-fields.ts`, `specialist-onboarding-validation.ts`
- `application-to-trainer.ts` — application → Trainer + profile override mapping

## Admin approval

- `admin-applications-service.ts`, `admin-applications-seed.ts`
- `approved-specialist-profiles-store.ts` — approved public profiles (Phase 3c dual-write → `specialist_profiles`)
- `profiles/specialist-profiles-db.ts` — Supabase CRUD for public specialist listings
- `admin-specialists-service.ts`, `admin-specialist-meta-store.ts`

## Specialist dashboard

- `managed-specialist-profile.ts` — session id resolve, save orchestration, demo vs real
- `specialist-dashboard-mode.ts` — pending / free / pro dashboard modes
- `specialist-dashboard-analytics.ts`, `specialist-dashboard-stats.ts`, `specialist-dashboard-subscription.ts`
- `specialist-premium.ts`
- `specialist-public-listing.ts` — hide stored Pro extras on Marketplace until the specialist restores a paid plan; owner Live tab can still preview a locked intro video
- `specialist-intro-video.ts` — Pro / PRO+ “Hi, I'm X” intro clip helpers (form ↔ Trainer)
- `specialist-profile-welcome.ts` — every specialist login → incomplete tasks + membership/trial/boost prompt
- `inquiry/specialist-welcome-inquiry.ts` — one-time SMOAC Team welcome thread in Inquiries (new specialists)
- `inquiry/specialist-welcome-help-server.ts` — specialist help in that thread: in-app ack plus support email with Reply-To

## Specialist profile edit

- `specialist-profile-store.ts` — override persistence + listeners (`smoac_specialist_profile_overrides`)
- `specialist-profile-overrides.ts` — form ↔ overrides, apply to Trainer
- `specialist-pricing.ts` — in-depth profile offerings (type, price, included, commitment); Marketplace card range is `session-price.ts`
- `specialist-right-fit.ts` — “Are we the right fit?” copy + starter prompts

## Public marketplace / catalog

- `marketplace-public-catalog.ts` — approved-only public list; pending hidden via `smoac_hidden_specialists`
- `explore.ts`, `explore-url.ts`, `explore-active-filters.ts`, `explore-location-filters.ts`
- `apple-maps.ts` — MapKit JS loader (Explore + profile radius preview)
- `recent-searches-store.ts`, `recent-searches-storage.ts` — Explore query history (writes on search; read UI TBD)
- `search-query-parser.ts`, `trainers.ts` (filter helpers)
- `trainer-reviews.ts` — seed/demo hero ★ + card counts (catalog; not live SMOAC)
- `footer-nav.ts` — `FOOTER_NAV_GROUPS` for `Footer.tsx`
- `legal-content.ts` — copy for `LegalDocumentPage` routes
- `navigation.ts` — `SITE_ROUTES` canonical paths
- `specialist-funnel.ts` — hidden `/for-specialists` ads landing; CTA keeps campaign tags
- `ranking-metro.ts`, `ranking-hero.ts`, `smoac-rankings.ts` — city rankings board + navy/skyline hero

## SMOAC client reviews (live Supabase)

- `reviews/specialist-reviews-client.ts` — fetch + `submit_specialist_review` RPC
- `reviews/specialist-review-types.ts` — shared types

Do **not** merge with `trainer-reviews.ts` (demo/Google) or `specialist-reputation.ts` (dashboard mock).

## Image upload / crop

- `media/crop-image.ts` — bake/crop canvas helpers (`prepareImageDataUrlForUpload`, `getCroppedImageDataUrl`, `readFileAsDataUrl`)
- `media/specialist-media-upload.ts` — HEIC reject + photo POST + signed video upload
- `media/video-file.ts` — phone video type + 45s duration check
- `media/slideshow-frame.ts` — header slideshow frame map (legacy area framing + baked crops)
- `applications/application-media-upload.ts` — onboarding data-URL → storage before application upsert

## Auth (Phase 2)

- `auth/marketplace-auth.ts` — Supabase sign-in/up/reset/admin
- `profiles/profile-service.ts` — `profiles` + `user_roles` upserts
- `client-profile-location.ts` — profile ZIP → header/explore
- `auth-session-store.ts`, `auth-session-storage.ts` — session snapshot (dev fallback)
- `dev-auth.ts` — mock credentials when Supabase env absent (`npm run dev` only)

See `docs/PHASE2_AUTH_ARCHITECTURE.md`.

## Storage helpers

- `dev-storage-keys.ts` — Phase 3 localStorage key registry
- `user-location-storage.ts`, `user-location-store.ts`
- `geo/*`, `zip-to-marketplace-city.ts`

## Clients

- `admin-clients-service.ts`, `create-account-profile-storage.ts`
- `saved-trainers-service.ts`, `saved-trainers-store.ts`, `saved-trainers-storage.ts` (Phase 3a — Supabase + legacy import)
- `specialist-saves.ts` — pending save after login

## Admin platform

- permissions, notifications
- live revenue via `/api/admin/revenue` + Stripe sync (`fetchStripeMrrCents`, `fetchStripeCollectedWeek`)
- live overview via `/api/admin/platform-pulse` (`site_visits` + Stripe)
- token-gated aggregate analytics via `/api/admin/analytics` (`ANALYTICS_API_TOKEN`)
- specialist roster $ from Stripe-synced `specialist_billing`, not profile flags
- `internal-auth*.ts`, `internal-routes.ts`
- `admin-email-catalog.ts`, `admin-email-store.ts`, `admin-email-db.ts`, `admin-email-send.ts`, `admin-email-audience.ts`, `admin-email-analytics.ts` — admin Email tab (live Resend + cron)

## Cross-cutting

- `email/confirmation-email-service.ts`
- `validation/email.ts`
- `toast-store.ts`, `dev-auth.ts`

## Demo / seed data (not runtime logic)

- `@/constants/specialist-dashboard-mock.ts` — demo analytics, leads, ids
- `@/data/demo/dev-dashboard-trainer.ts` — isolated dev-login dashboard seed
- `@/data/dashboard-mock.ts`, `@/data/trainers.ts`
