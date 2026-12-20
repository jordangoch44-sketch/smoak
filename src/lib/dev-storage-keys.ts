/**
 * localStorage keys for marketplace data still on Phase 3 local persistence.
 * Auth session keys: see auth-session-storage.ts (dev fallback when Supabase off).
 */
export const DEV_AUTH_STORAGE_KEY = "smoac_dev_auth";
/** Company portal session — owner / staff / internal employees */
export const INTERNAL_AUTH_STORAGE_KEY = "smoac_internal_auth";
export const DEV_CREATE_ACCOUNT_PROFILE_KEY = "smoac_create_account_profile";
export const DEV_SPECIALIST_APPLICATIONS_KEY = "smoac_specialist_applications";
export const DEV_CLIENT_APPLICATIONS_KEY = "smoac_client_applications";
export const DEV_APPROVED_SPECIALIST_PROFILES_KEY =
  "smoac_approved_specialist_profiles";
export const DEV_SPECIALIST_ONBOARDING_DRAFT_KEY = "smoac_specialist_onboarding_draft";
/** @deprecated Global key — migrated to per-user `smoac_saved_specialists_${userId}` */
export const DEV_SAVED_SPECIALISTS_KEY = "smoac_saved_specialists";
export const DEV_HIDDEN_SPECIALISTS_KEY = "smoac_hidden_specialists";
/** DEV — admin specialist flags (visibility, featured, top ranked, premium) */
export const DEV_ADMIN_SPECIALIST_META_KEY = "smoac_admin_specialist_meta";
/** Admin nav badges — item IDs last seen when a section tab was opened */
export const DEV_ADMIN_SECTION_BADGE_SEEN_KEY =
  "smoac_admin_section_badge_seen";
/** Admin email catalog — automated + one-time templates (framework, not live send) */
export const DEV_ADMIN_EMAIL_CATALOG_KEY = "smoac_admin_email_catalog";
export const DEV_PENDING_SAVE_KEY = "smoac_pending_save";
/** Survives email-confirm gap before profiles/roles can be written */
export const DEV_PENDING_MARKETPLACE_SIGNUP_KEY =
  "smoac_pending_marketplace_signup";
/** Once-per-browser marker so client welcome email isn’t double-sent */
export const CLIENT_WELCOME_EMAIL_SENT_PREFIX = "smoac_client_welcome_sent:";
/** Inquiry signup created an account; welcome waits until that inquiry sends. */
export const INQUIRY_SIGNUP_WELCOME_PENDING_KEY =
  "smoac_inquiry_signup_welcome_pending";
/** Save-heart signup created an account; welcome includes that specialist once. */
export const SAVE_SIGNUP_WELCOME_PENDING_KEY =
  "smoac_save_signup_welcome_pending";
/**
 * sessionStorage. “Your New Profile” chip after the first save that creates
 * an account. Cleared when they leave the profile tab, so it does not return.
 */
export const NEW_PROFILE_CHIP_SESSION_KEY = "smoac_new_profile_chip";
/** Local fallback inbox when Supabase inquiry tables are unavailable */
export const LOCAL_INQUIRIES_STORAGE_KEY = "smoac_local_inquiries";
/** Specialist portal inquiry alerts (local + same-browser notify) */
export const SPECIALIST_INQUIRY_NOTIFICATIONS_KEY =
  "smoac_specialist_inquiry_notifications";
/** Clients tab dot — roster joins and finished workouts already opened */
export const CLIENT_NAV_SEEN_KEY = "smoac_client_nav_seen";
/** Workouts tab badge — coach-sent workouts the client has already opened */
export const WORKOUT_NAV_SEEN_KEY = "smoac_workout_nav_seen";
/** Specialist welcome modal — login count per user, shown every third login */
export const PROFILE_WELCOME_LOGIN_COUNT_KEY = "smoac_profile_welcome_logins";
/** Explore search history (write-only until recent-search chips ship) */
export { RECENT_SEARCHES_STORAGE_KEY } from "@/lib/recent-searches-storage";
/** Per-client workout calendar (local until synced) */
export const CLIENT_WORKOUTS_STORAGE_PREFIX = "smoac_client_workouts_";
/** iPhone-only choice to read Apple Health. The workouts themselves are not stored. */
export const APPLE_HEALTH_CONNECTED_KEY = "smoac_apple_health_connected";
export const APPLE_HEALTH_DISMISS_KEY = "smoac_apple_health_dismiss_until";

/** @deprecated DEV migration source */
export const LEGACY_AUTH_STORAGE_KEY = "smoac-auth-session";
/** @deprecated DEV migration source */
export const LEGACY_SAVED_SPECIALISTS_KEY = "smoac:saved-trainer-ids";

export interface PendingSaveRecord {
  specialistId: string;
  specialistName?: string;
  profilePath?: string;
  actionType?: "save_specialist";
  createdAt: string;
}
