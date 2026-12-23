<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# SMOAC — Agent guide (read first)

Luxury wellness marketplace (Next.js 16 App Router, React 19, Tailwind v4). **Preserve working behavior before adding features.** Prefer deleting dead code over stacking patches.

## Start here

| Doc | Purpose |
|-----|---------|
| [`src/ARCHITECTURE.md`](src/ARCHITECTURE.md) | Folder layout, layers, routes, core flows |
| [`README.md`](README.md) | Dev setup, iPhone/LAN testing, scripts |
| [`src/components/README.md`](src/components/README.md) | Feature folders + UI rules |
| [`src/lib/README.md`](src/lib/README.md) | Domain modules (no React) |
| [`src/contexts/README.md`](src/contexts/README.md) | Global client state + provider order |

## Route map (`src/app`)

| Route group | URL examples | Layout / notes |
|-------------|--------------|----------------|
| `(site)` | `/`, `/explore`, `/trainers/[id]`, `/saved`, `/login`, footer/legal pages | `SiteHeader`, `Footer`, `AppProviders`, `site-shell.css` |
| `(diagnostics)` | `/tap-test` | **No** site chrome — hydration/tap probe only |
| Root `layout.tsx` | All routes | Fonts, `globals.css`, metadata |

Pages stay **thin**: metadata + import a `*PageClient` or section components from `components/{feature}/`.

## Provider stack (site routes only)

```
AuthSessionProvider
  └── SavedTrainersProvider  ← login gate modal + saved IDs store
        └── SaveToastProvider
              └── children
```

- **Save heart**: `SaveTrainerButton` → `useSavedTrainers()` + `useSaveToast()`. Copy/toasts: `lib/saved-ui.ts`. Logged-out gate: `openSaveQuickSignup` → `SaveQuickSignupModal` / `SaveSuccessModal` on `SavedTrainersProvider` (same lightweight client account path as inquiry).
- **Mobile tabs**: `MobileBottomNav` in `(site)/layout.tsx`; menu: `MobileUtilityDrawer`.
- **Auth**: `useAuthSession()` — dev sessions in `localStorage` via `lib/auth-session-store.ts`.
- **Session proxy (Next 16)**: `src/proxy.ts` calls `lib/supabase/middleware.ts` `updateSession()` on protected routes — not root `middleware.ts`.

## Interaction rules (do not regress)

1. **No new full-screen `pointer-events: none` on `.app-main`** — use a portaled overlay with `pointer-events: auto` instead (`login-gate`).
2. **iOS Safari scroll lock**: use body classes + `.app-main { overflow: hidden }` under `@supports (-webkit-touch-callout: none)` in `globals.css` — never `touch-action: none` on `body`, avoid inline `body.style.overflow` in modals.
3. **Mobile page transitions**: `PageTransition` skips `AnimatePresence` on mobile — do not reintroduce exit layers that steal taps.
4. **Save control**: real `<button>`, heart **outside** card `<Link>`, `data-save-control` on slot — use `onClick` + `stopPropagation`, not pointer-up/click dedupe hacks.
5. **Header overlays**: mount only when open (`HeaderOverlayRoot`, desktop `SavedPanelDropdown` in `SiteHeader`).
6. **Specialist dashboard hydrate**: do not block `/specialist-dashboard` on the public marketplace catalog. Refreshing `specialist_profiles` must not set `hydrated = false` (that returns everyone to “Loading your dashboard…”). Coalesce in-flight hydrates so a second fetch cannot cancel the unstick timeout. Loading screens must grow a Retry after a stall.

## CSS organization

| File | Scope |
|------|--------|
| `globals.css` | Tokens, Tailwind, scroll-lock, imports `site-chrome`, `login-gate`, `mobile-safari` |
| `site-shell.css` | Homepage + header panels (`home`, `saved-panel`) |
| `site-chrome.css` | Header, z-index tokens, tap allowlist for controls |
| Feature CSS | `explore.css`, `profile.css`, `specialist-reviews.css`, `footer.css`, `dashboard.css`, etc. |

## Reviews (do not merge sources)

Specialist profiles show **two separate** reputation systems:

| Source | Module / UI | Notes |
|--------|-------------|--------|
| **SMOAC client reviews** | `lib/reviews/`, `SmoacReviewsSection`, `useSpecialistReviews` | Live Supabase; submit via `submit_specialist_review` RPC |
| **Catalog / Google demo** | `lib/trainer-reviews.ts`, `ProfileGoogleReviewsLink` | Seed `reviewSources`; hero ★ uses `resolveTrainerReviewDisplay` |
| **Dashboard reputation** | `lib/specialist-reputation.ts` | Specialist dashboard mock feed only |

Never average SMOAC and Google counts. Hero shows classic ★ + total plus a separate SMOAK line.

## Named differently (do not rename)

Stored names are older than the UI. Keep them; map in code.

| You mean | Stored as | Notes |
|----------|-----------|--------|
| Header slideshow photos | `media.trainingVideoUrls` | Dashboard form: `photoNotes` |
| Profile videos | `videoNotes` (profile overrides) | PRO+ only. Phone upload, 45s max. Do not put videos in `trainingVideoUrls` |
| Video pin thumbnails | `videoPostersJson` | Chosen still, trimmed length, and optional `trimStart` / `trimEnd` for slideshow playback. |
| Slideshow framing | `slideshowFramesJson` | Legacy pan/zoom for old photos; new photos are baked JPEGs |

Specialist crop → data URL → `/api/media/specialist-application`. Client avatars use `getCroppedAvatarFile` (a File). Do not merge those helpers.

## Footer & legal routes

Global footer: `components/layout/Footer.tsx` + `lib/footer-nav.ts` (`FOOTER_NAV_GROUPS`).  
Legal pages use `LegalDocumentPage` + content from `lib/legal-content.ts`.  
Canonical paths: `SITE_ROUTES` in `lib/navigation.ts` (`/pricing`, `/contact`, `/faq`, `/safety`, `/privacy`, `/terms`, `/cookies`, `/accessibility`, etc.).

## Client workouts (launch ceiling)

The client owns the log and can use it with or without a trainer. A specialist can invite a client, send a workout onto a day, and see what happened to **that** workout: sent, started, or done, plus the weights and reps logged on those exercises.

Roster cards may show last finished workout, finished-per-week over the last 4 weeks, weeks since they accepted, and a done count. Those numbers come only from workouts the specialist sent.

Do not add, for launch: programs, specialist access to the client’s private log or body weight, missed-session alerts, or editing a workout the client already started.

## Adding a feature (checklist)

1. Types → `src/types/` (+ `types/index.ts`).
2. Data/API helpers → `src/data/` or `src/lib/` (pure TS, no hooks).
3. UI → `src/components/{feature}/` (+ `index.ts` barrel if multiple exports).
4. Client state → `src/contexts/` or `src/hooks/` (one source of truth).
5. Route → `src/app/(site)/{route}/page.tsx` only.
6. Run `npm run typecheck` and `npm run build`.

## Dev accounts (mock)

- Client: `client@smoac.com` / `client123`
- Specialist: use login page specialist flow / dev helpers in `lib/dev-auth.ts`

## iPhone testing

Use `npm run dev:lan` and the Mac LAN IP — not `localhost` on device. See `README.md` and `/tap-test`.

## Deprecated (do not reintroduce)

- `SaveGateContext` / `SaveGateProvider` — use `useSavedTrainers().openSaveQuickSignup`
- Logged-out save → do not reintroduce Log in / Create account / Continue browsing gates; use `SaveQuickSignupModal`
- `Navbar` import — use `SiteHeader`
- Root `middleware.ts` — use `src/proxy.ts` (Next.js 16 proxy convention)
- Per-card login modals — gate is global on `SavedTrainersProvider`
