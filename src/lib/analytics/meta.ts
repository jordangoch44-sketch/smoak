/**
 * Meta Pixel + first-party attribution.
 * Pixel calls no-op when NEXT_PUBLIC_META_PIXEL_ID is unset or fbq is missing.
 * Never send email, name, phone, or street address.
 */

export type MetaUserType = "specialist" | "consumer";
export type MetaViewContentType = "specialist_profile" | "landing";
export type MetaRegistrationMethod = "email" | "google" | "apple";

export interface MetaViewContentParams {
  content_type: MetaViewContentType;
  content_ids?: string[];
  city?: string;
  zip?: string;
}

export interface AttributionTouch {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  fbclid: string | null;
}

export interface StoredAttribution {
  first: AttributionTouch;
  last: AttributionTouch;
  first_seen_at: string;
  first_referrer: string | null;
  first_landing_page: string | null;
}

const FIRST_KEY = "smoac_attr_first";
const LAST_KEY = "smoac_attr_last";
const FIRST_SEEN_KEY = "smoac_attr_first_seen_at";
const FIRST_REFERRER_KEY = "smoac_attr_first_referrer";
const FIRST_LANDING_KEY = "smoac_attr_first_landing_page";
const COMPLETE_REG_PREFIX = "smoac_meta_complete_reg:";
const SIGNUP_STARTED_PREFIX = "smoac_meta_signup_started:";
const PROFILE_COMPLETED_PREFIX = "smoac_meta_profile_completed:";

const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

const MAX_ATTR_LEN = 200;
const MAX_URL_LEN = 500;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

let lastPageViewKey: string | null = null;
let lastViewContentKey: string | null = null;

function emptyTouch(): AttributionTouch {
  return {
    utm_source: null,
    utm_medium: null,
    utm_campaign: null,
    utm_content: null,
    utm_term: null,
    fbclid: null,
  };
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

/** Pixel ID from the public env var. Empty / invalid → tracking stays off. */
export function getMetaPixelId(): string | null {
  const raw = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() ?? "";
  if (!raw || !/^\d+$/.test(raw)) return null;
  return raw;
}

export function isMetaPixelEnabled(): boolean {
  return getMetaPixelId() !== null;
}

function newEventId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    /* fall through */
  }
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function clampAttr(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_ATTR_LEN);
}

function clampUrl(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_URL_LEN);
}

function currentReferrer(): string | null {
  try {
    return typeof document !== "undefined"
      ? clampUrl(document.referrer)
      : null;
  } catch {
    return null;
  }
}

function readString(key: string): string | null {
  if (!isBrowser()) return null;
  try {
    return clampUrl(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeString(key: string, value: string | null): void {
  if (!isBrowser() || !value) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage blocked — attribution is best-effort */
  }
}

function publicArea(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return undefined;
  return trimmed.slice(0, 80);
}

function readJson<T>(key: string): T | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked — attribution is best-effort */
  }
}

function readTouch(key: string): AttributionTouch | null {
  const parsed = readJson<Partial<AttributionTouch>>(key);
  if (!parsed || typeof parsed !== "object") return null;
  return {
    utm_source: clampAttr(parsed.utm_source),
    utm_medium: clampAttr(parsed.utm_medium),
    utm_campaign: clampAttr(parsed.utm_campaign),
    utm_content: clampAttr(parsed.utm_content),
    utm_term: clampAttr(parsed.utm_term),
    fbclid: clampAttr(parsed.fbclid),
  };
}

function touchHasTags(touch: AttributionTouch): boolean {
  return Boolean(
    touch.utm_source ||
      touch.utm_medium ||
      touch.utm_campaign ||
      touch.utm_content ||
      touch.utm_term ||
      touch.fbclid
  );
}

function parseTouchFromSearch(search: string): AttributionTouch {
  const touch = emptyTouch();
  try {
    const params = new URLSearchParams(
      search.startsWith("?") ? search.slice(1) : search
    );
    for (const key of UTM_KEYS) {
      touch[key] = clampAttr(params.get(key));
    }
    touch.fbclid = clampAttr(params.get("fbclid"));
  } catch {
    return emptyTouch();
  }
  return touch;
}

function fbqReady(): boolean {
  return isBrowser() && isMetaPixelEnabled() && typeof window.fbq === "function";
}

function whenFbqReady(run: () => void): void {
  if (!isBrowser() || !isMetaPixelEnabled()) return;
  if (fbqReady()) {
    run();
    return;
  }
  let attempts = 0;
  const tick = () => {
    attempts += 1;
    if (fbqReady()) {
      run();
      return;
    }
    if (attempts < 40) window.setTimeout(tick, 50);
  };
  window.setTimeout(tick, 50);
}

function trackStandard(
  event: string,
  params?: Record<string, unknown>
): void {
  whenFbqReady(() => {
    try {
      window.fbq!("track", event, params ?? {}, { eventID: newEventId() });
    } catch {
      /* never block UI */
    }
  });
}

function trackCustom(event: string, params?: Record<string, unknown>): void {
  whenFbqReady(() => {
    try {
      window.fbq!("trackCustom", event, params ?? {}, { eventID: newEventId() });
    } catch {
      /* never block UI */
    }
  });
}

function sessionFlag(key: string): boolean {
  if (!isBrowser()) return false;
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function setSessionFlag(key: string): void {
  if (!isBrowser()) return;
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
    /* ignore */
  }
}

function localFlag(key: string): boolean {
  if (!isBrowser()) return false;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function setLocalFlag(key: string): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    /* ignore */
  }
}

/** Capture UTMs / fbclid. First-touch is the first tagged touch: an untagged
 * first visit is replaced when a tagged visit arrives. Last-touch updates on
 * tagged visits. */
export function captureAttribution(search?: string): StoredAttribution | null {
  if (!isBrowser()) return null;
  try {
    const incoming = parseTouchFromSearch(
      search ?? window.location.search ?? ""
    );
    const now = new Date().toISOString();
    let firstSeen = "";
    try {
      firstSeen = window.localStorage.getItem(FIRST_SEEN_KEY)?.trim() ?? "";
    } catch {
      firstSeen = "";
    }
    if (firstSeen) {
      const firstSeenMs = Date.parse(firstSeen);
      if (
        !Number.isNaN(firstSeenMs) &&
        Date.now() - firstSeenMs > THIRTY_DAYS_MS
      ) {
        /* First touch is stale — clear it and start a fresh first touch. */
        try {
          window.localStorage.removeItem(FIRST_KEY);
          window.localStorage.removeItem(LAST_KEY);
          window.localStorage.removeItem(FIRST_SEEN_KEY);
          window.localStorage.removeItem(FIRST_REFERRER_KEY);
          window.localStorage.removeItem(FIRST_LANDING_KEY);
        } catch {
          /* ignore */
        }
        firstSeen = "";
      }
    }
    if (!firstSeen) {
      firstSeen = now;
      try {
        window.localStorage.setItem(FIRST_SEEN_KEY, firstSeen);
      } catch {
        /* ignore */
      }
    }

    const existingFirst = readTouch(FIRST_KEY);
    if (!existingFirst) {
      writeJson(FIRST_KEY, incoming);
      writeString(FIRST_REFERRER_KEY, currentReferrer());
      writeString(
        FIRST_LANDING_KEY,
        clampUrl(`${window.location.pathname}${window.location.search}`)
      );
    } else if (!touchHasTags(existingFirst) && touchHasTags(incoming)) {
      /* The stored first touch came from an untagged visit — the first
       * tagged touch takes over as first-touch so an ad click is not
       * stuck behind an earlier organic visit. */
      writeJson(FIRST_KEY, incoming);
      writeString(FIRST_REFERRER_KEY, currentReferrer());
      writeString(
        FIRST_LANDING_KEY,
        clampUrl(`${window.location.pathname}${window.location.search}`)
      );
      try {
        window.localStorage.setItem(FIRST_SEEN_KEY, now);
      } catch {
        /* ignore */
      }
    }

    if (touchHasTags(incoming)) {
      writeJson(LAST_KEY, incoming);
    } else if (!readTouch(LAST_KEY)) {
      writeJson(LAST_KEY, incoming);
    }

    return readStoredAttribution();
  } catch {
    return null;
  }
}

export function readStoredAttribution(): StoredAttribution {
  const first = readTouch(FIRST_KEY) ?? emptyTouch();
  const last = readTouch(LAST_KEY) ?? emptyTouch();
  let firstSeen = "";
  if (isBrowser()) {
    try {
      firstSeen = window.localStorage.getItem(FIRST_SEEN_KEY)?.trim() ?? "";
    } catch {
      firstSeen = "";
    }
  }
  return {
    first,
    last,
    first_seen_at: firstSeen || new Date().toISOString(),
    first_referrer: readString(FIRST_REFERRER_KEY),
    first_landing_page: readString(FIRST_LANDING_KEY),
  };
}

/** Payload for profiles attribution columns. Organic visits store nulls. */
export function attributionProfileFields(): Record<string, string | null> {
  const stored = isBrowser()
    ? readStoredAttribution()
    : {
        first: emptyTouch(),
        last: emptyTouch(),
        first_seen_at: "",
        first_referrer: null,
        first_landing_page: null,
      };
  const hasAny =
    touchHasTags(stored.first) ||
    touchHasTags(stored.last) ||
    Boolean(stored.first_seen_at);
  return {
    first_utm_source: stored.first.utm_source,
    first_utm_medium: stored.first.utm_medium,
    first_utm_campaign: stored.first.utm_campaign,
    first_utm_content: stored.first.utm_content,
    first_utm_term: stored.first.utm_term,
    last_utm_source: stored.last.utm_source,
    last_utm_medium: stored.last.utm_medium,
    last_utm_campaign: stored.last.utm_campaign,
    last_utm_content: stored.last.utm_content,
    last_utm_term: stored.last.utm_term,
    first_fbclid: stored.first.fbclid,
    last_fbclid: stored.last.fbclid,
    first_seen_at: hasAny && stored.first_seen_at ? stored.first_seen_at : null,
    first_referrer: stored.first_referrer,
    first_landing_page: stored.first_landing_page,
  };
}

export function trackPageView(routeKey?: string): void {
  if (!isBrowser()) return;
  const key =
    routeKey?.trim() ||
    `${window.location.pathname}${window.location.search}`;
  if (lastPageViewKey === key) return;
  lastPageViewKey = key;
  trackStandard("PageView");
}

export function trackViewContent(params: MetaViewContentParams): void {
  const ids = (params.content_ids ?? []).map((id) => id.trim()).filter(Boolean);
  const key = `${params.content_type}:${ids.join(",")}:${params.city ?? ""}:${params.zip ?? ""}`;
  if (lastViewContentKey === key) return;
  lastViewContentKey = key;

  const payload: Record<string, unknown> = {
    content_type: params.content_type,
  };
  if (ids.length > 0) payload.content_ids = ids;
  const city = publicArea(params.city);
  const zip = publicArea(params.zip);
  if (city) payload.city = city;
  if (zip) payload.zip = zip;
  trackStandard("ViewContent", payload);
}

export function trackSignupStarted(userType: MetaUserType): void {
  const flag = `${SIGNUP_STARTED_PREFIX}${userType}`;
  if (sessionFlag(flag)) return;
  setSessionFlag(flag);
  trackCustom("SignupStarted", { user_type: userType });
}

export function trackCompleteRegistration(params: {
  user_type: MetaUserType;
  registration_method: MetaRegistrationMethod;
  userId?: string;
}): void {
  const dedupeId = params.userId?.trim() || params.user_type;
  const flag = `${COMPLETE_REG_PREFIX}${dedupeId}`;
  if (localFlag(flag)) return;
  setLocalFlag(flag);
  const payload: Record<string, unknown> = {
    user_type: params.user_type,
    registration_method: params.registration_method,
    status: true,
  };
  const { first } = readStoredAttribution();
  if (first.utm_source) payload.utm_source = first.utm_source;
  if (first.utm_medium) payload.utm_medium = first.utm_medium;
  if (first.utm_campaign) payload.utm_campaign = first.utm_campaign;
  trackStandard("CompleteRegistration", payload);
}

export function trackSpecialistProfileCompleted(params?: {
  city?: string;
  zip?: string;
  userId?: string;
}): void {
  const dedupeId = params?.userId?.trim() || "specialist";
  const flag = `${PROFILE_COMPLETED_PREFIX}${dedupeId}`;
  if (localFlag(flag)) return;
  setLocalFlag(flag);
  const payload: Record<string, unknown> = { user_type: "specialist" };
  const city = publicArea(params?.city);
  const zip = publicArea(params?.zip);
  if (city) payload.city = city;
  if (zip) payload.zip = zip;
  trackCustom("SpecialistProfileCompleted", payload);
}

export function metaUserTypeFromRole(
  role: string | null | undefined
): MetaUserType {
  return role === "specialist" ? "specialist" : "consumer";
}

/** Test helper — reset in-memory PageView / ViewContent guards. */
export function resetMetaTrackingGuardsForTests(): void {
  lastPageViewKey = null;
  lastViewContentKey = null;
}
