/**
 * First-party product analytics events — onboarding funnel + page behavior.
 * Anonymous: a random per-tab session id, the event name, and coarse
 * properties only. Never send email, name, phone, or street address.
 * Browser posts to first-party `/api/analytics/events` (Safari-friendly).
 */
import { postAnalyticsBeacon } from "@/lib/analytics-beacon";
import { readStoredAttribution } from "@/lib/analytics/meta";

export type ProductUserType = "specialist" | "consumer";

export type ProductEventType =
  | "page_view"
  | "page_exit"
  | "onboarding_started"
  | "onboarding_step_viewed"
  | "onboarding_step_completed"
  | "onboarding_completed"
  | "profile_published"
  | "signup_completed"
  | "specialist_landing_view"
  | "specialist_landing_cta_click";

const SESSION_KEY = "smoac_analytics_session";
const MAX_STEP_DURATION_SECONDS = 3600;

/**
 * Specialist onboarding steps, in order — the canonical beats of
 * `listSpecialistInterviewBeats` (src/lib/specialist-onboarding-interview.ts).
 * Folded beats (gender, professional-title, password, certifications,
 * instagram, website) render inside their parent beat and are not separate
 * steps. `street` only appears for in-person / both service types.
 */
export const SPECIALIST_ONBOARDING_STEPS = [
  "professional-type",
  "full-name",
  "business-name",
  "email",
  "phone",
  "photo",
  "service-type",
  "location",
  "street",
  "service-area",
  "specialties",
  "bio",
  "training-options",
  "pricing",
  "preview",
] as const;

/**
 * Consumer create-account steps, in order (CreateAccountWizardClient).
 * Step 1 is the account-type choice; specialists branch into the specialist
 * wizard from there, so consumer events fire once the client path is taken.
 */
export const CONSUMER_ONBOARDING_STEPS = [
  "account-type",
  "account-details",
] as const;

/** crypto.randomUUID is unavailable in non-secure contexts (e.g. LAN HTTP on iPhone). */
function randomSessionId(): string {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Per-tab analytics session id (sessionStorage — dies with the tab). */
export function getAnalyticsSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 8) return existing;
    const id = randomSessionId();
    window.sessionStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    /* storage blocked — fall back to a per-call id (events still count) */
    return randomSessionId();
  }
}

export interface ProductEventInput {
  user_type?: ProductUserType | null;
  path?: string | null;
  step_id?: string | null;
  step_index?: number | null;
  duration_seconds?: number | null;
}

/** Fire-and-forget product event — never blocks or breaks the UI. */
export function trackProductEvent(
  eventType: ProductEventType,
  input: ProductEventInput = {}
): void {
  if (typeof window === "undefined") return;

  let utmSource: string | null = null;
  let utmCampaign: string | null = null;
  try {
    const { first, last } = readStoredAttribution();
    utmSource = first.utm_source ?? last.utm_source;
    utmCampaign = first.utm_campaign ?? last.utm_campaign;
  } catch {
    /* attribution is best-effort */
  }

  postAnalyticsBeacon("/api/analytics/events", {
    event_type: eventType,
    user_type: input.user_type ?? null,
    session_id: getAnalyticsSessionId(),
    path: input.path ? input.path.slice(0, 300) : null,
    step_id: input.step_id ? input.step_id.slice(0, 80) : null,
    step_index: input.step_index ?? null,
    duration_seconds:
      input.duration_seconds == null
        ? null
        : Math.min(
            MAX_STEP_DURATION_SECONDS,
            Math.max(0, Math.round(input.duration_seconds))
          ),
    utm_source: utmSource,
    utm_campaign: utmCampaign,
  });
}

export function trackSignupCompleted(userType: ProductUserType): void {
  trackProductEvent("signup_completed", { user_type: userType });
}

/** Fired from the admin activation flow when a specialist profile goes live. */
export function trackProfilePublished(): void {
  trackProductEvent("profile_published", { user_type: "specialist" });
}

export interface OnboardingTracker {
  /** Fire onboarding_started once per tracker instance. */
  start: () => void;
  /** Fire onboarding_step_viewed and start timing the step. */
  viewStep: (stepId: string, stepIndex: number) => void;
  /** Fire onboarding_step_completed for the current step with elapsed time. */
  completeCurrentStep: () => void;
  /** Fire onboarding_completed once per tracker instance. */
  finish: () => void;
}

/**
 * Per-flow step tracker: dedupes repeated views of the same step and
 * repeated completions, and measures time spent on each step.
 */
export function createOnboardingTracker(
  userType: ProductUserType
): OnboardingTracker {
  let started = false;
  let finished = false;
  let current: { stepId: string; stepIndex: number; viewedAt: number } | null =
    null;
  const completedSteps = new Set<string>();

  return {
    start() {
      if (started) return;
      started = true;
      trackProductEvent("onboarding_started", { user_type: userType });
    },
    viewStep(stepId, stepIndex) {
      if (current?.stepId === stepId) return;
      current = { stepId, stepIndex, viewedAt: Date.now() };
      trackProductEvent("onboarding_step_viewed", {
        user_type: userType,
        step_id: stepId,
        step_index: stepIndex,
      });
    },
    completeCurrentStep() {
      if (!current || completedSteps.has(current.stepId)) return;
      completedSteps.add(current.stepId);
      trackProductEvent("onboarding_step_completed", {
        user_type: userType,
        step_id: current.stepId,
        step_index: current.stepIndex,
        duration_seconds: (Date.now() - current.viewedAt) / 1000,
      });
    },
    finish() {
      if (finished) return;
      finished = true;
      trackProductEvent("onboarding_completed", { user_type: userType });
    },
  };
}
