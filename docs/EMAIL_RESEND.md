# SMOAC transactional email (Resend)

Inquiry + application emails go through `src/lib/email/email-transport.ts` and share a branded HTML shell in `src/lib/email/email-html-shell.ts` (dark graphite, SMOAC Color spectrum rim, wordmark, spectrum CTA). Plain-text fallback is always included. Inquiry emails link into the SMOAC thread. “Email directly” goes to a smoac.com page that opens the draft, so the message itself does not contain the other person’s address. They do not set `reply_to`. A direct email stays in the recipient’s inbox and is not copied into the thread. Other informational mail sends **From** `noreply@smoac.com` with **Reply-To** `support@smoac.com`, and the HTML footer includes that inbox.

- **With `RESEND_API_KEY`:** real sends via Resend (HTML + text)
- **Without:** payloads log to the server console (safe for local UI work)

**Prod check:** `GET https://smoac.com/api/email/status` → `{"mode":"resend"}` when live.

## Setup (MVP)

1. Create a free account at [resend.com](https://resend.com)
2. **API Keys** → Create key → copy it
3. For quick testing (no custom domain), Resend allows:
   - `from`: `SMOAC <onboarding@resend.dev>`
   - `to`: **only your own Resend account email**
4. Add to `.env.local` (never commit):

```bash
RESEND_API_KEY=re_xxxxxxxx
EMAIL_FROM=SMOAC <onboarding@resend.dev>
EMAIL_REPLY_TO=support@smoac.com
NEXT_PUBLIC_SITE_URL=https://smoac.com
```

`NEXT_PUBLIC_SITE_URL` is used for logo + CTA absolute URLs in HTML emails.

5. Restart the Next.js server (`npm run dev` / `npm run start:lan`)

6. Smoke test:

```bash
npm run test:email -- you@your-resend-signup-email.com
```

## Production domain

Before public launch, verify your domain in Resend and switch:

```bash
EMAIL_FROM=SMOAC <noreply@smoac.com>
EMAIL_REPLY_TO=support@smoac.com
```

(Prod Vercel already uses verified `SMOAC <noreply@smoac.com>` per `CURRENT_STATUS.md`.)

## What sends today

| Event | Recipient | Kind | Trigger |
|-------|-----------|------|---------|
| Client inquiry / reply | Specialist | `inquiry_specialist` | `POST /api/inquiry/submit` or `/api/inquiry/reply` |
| Specialist reply | Client | `inquiry_client` | `POST /api/inquiry/reply` |
| Client Join Now / complete-account | Client | `confirmation_client` | `sendClientWelcomeEmail` (deduped per browser) |
| Specialist application submitted | Specialist | `confirmation_specialist` | Onboarding submit |
| New client account | `support@smoac.com` | `ops_alert` | First client profile (or auth callback) |
| New specialist application | `support@smoac.com` | `ops_alert` | First application submit |
| Pro / PRO+ payment | `support@smoac.com` | `ops_alert` | Stripe subscription becomes active |
| Boost payment | `support@smoac.com` | `ops_alert` | Stripe `payment_intent.succeeded` |
| Specialist approved | Specialist | `approval_specialist` | Admin approve |
| Specialist rejected | Specialist | `rejection_specialist` | Admin reject |
| Specialist onboarding OTP | Specialist | `specialist_email_otp` | Server (not via `/api/email`) |
| Pro trial reminders | Specialist | `premium_trial_*` | Cron (server) |
| Workout streak emails | Client | `client_workout_*` | Hourly cron `/api/cron/client-workout-emails` |

Workout streak emails (milestone at 2/4/8/12/26/52 weeks, Friday 5pm–Saturday noon at-risk nudge, Sunday 9am recap) use the client's time zone from their workout log. Each send is recorded once in `client_workout_email_sends`. Clients turn them off from Edit profile or the email's unsubscribe link (`client_email_preferences.workout_emails`); a global marketing unsubscribe also stops them. Apply `supabase/production/apply-client-workout-emails-safe.sql`.

Support alerts are one email per account or charge. Apply `supabase/migrations/20260922120000_ops_alert_log.sql` so a Stripe retry does not send the same payment twice. Until that table exists, the alert still sends.

API: `POST /api/email` (browser-safe; key stays on server). Optional `html` field is accepted with `text`.

## Soft-launch email smoke checklist

Run each once against a real inbox before inviting trainers:

1. **Resend transport** — `npm run test:email -- you@…` (or confirm `/api/email/status` = `resend`)
2. **Client Join Now** — create client → receive “Welcome to SMOAC — your account is ready”
3. **Supabase confirm signup** (if confirm-email enabled) — branded “Confirm your SMOAC email”
4. **Magic link** (save/inquiry quick signup) → `/complete-account` → welcome email
5. **Forgot password** — “Reset your SMOAC password”
6. **Specialist OTP** — 6-digit code during onboarding
7. **Specialist application received** — after wizard submit
8. **Inquiry thread** — specialist notify on first message; client notify when the specialist replies
9. **Admin approve / reject** — approval live email + rejection closed email

## Auth emails

Magic link / password reset / signup confirm are **Supabase Auth** templates (dashboard), not this Resend stack.

Paste-ready branded HTML (same dark SMOAC shell):

[`docs/email-templates/supabase-auth/README.md`](./email-templates/supabase-auth/README.md)

Regenerate:

```bash
node scripts/generate-supabase-auth-emails.mjs
```

For production From-address branding, point Supabase Auth **custom SMTP** at Resend so Auth mail also comes from `SMOAC <noreply@smoac.com>`.

## Admin catalog emails (live)

Owner + Staff manage these from `/internal` → Email. Catalog rows persist in `admin_emails`. **Send now**, scheduled one-times, weekly, after-signup, and profile-incomplete all go through Resend (`kind: admin_broadcast`). Empty catalog until you add the real list.

| Piece | Where |
|-------|--------|
| Save / list / delete | `GET/POST /api/admin/emails`, `PATCH/DELETE /api/admin/emails/[id]` |
| Send now | `POST /api/admin/emails/[id]/send` |
| Recipients | `GET /api/admin/emails/[id]/recipients` |
| Resend non-openers | `POST /api/admin/emails/[id]/resend-non-openers` |
| Analytics | `GET /api/admin/emails/analytics?range=7d\|30d` |
| Hourly drain + automations | Vercel cron `GET /api/cron/admin-emails` (`Authorization: Bearer CRON_SECRET`) |
| Open / click / bounce / complaint | `POST /api/webhooks/resend` |
| Unsubscribe | `/email/unsubscribe?token=…` |

**Resend dashboard:** enable Open and Click tracking, then add a webhook to `https://smoac.com/api/webhooks/resend?token=RESEND_WEBHOOK_SECRET` for `email.delivered`, `email.opened`, `email.clicked`, `email.bounced`, `email.complained`. Cold-outreach campaign results (delivered / opened / clicked) come from these events. Set `RESEND_WEBHOOK_SECRET` on Vercel. Optional: `EMAIL_UNSUBSCRIBE_SECRET` (falls back to `CRON_SECRET`).

After-signup catalog emails fire when a welcome/confirmation send succeeds (in addition to the hardcoded transactional templates). Founding-specialist catalog mail fires on **approval**. Inactive specialists (30 days quiet) get a one-time catalog mail from hourly cron. The weekly digest is the only recurring calendar email.

Apply schema: `npm run apply:migration -- supabase/migrations/20260909010000_admin_emails.sql` (or `supabase/production/apply-admin-emails-safe.sql` in prod).
