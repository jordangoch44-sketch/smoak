import {
  CLIENT_WELCOME_EMAIL_SENT_PREFIX,
  SAVE_SIGNUP_WELCOME_PENDING_KEY,
} from "@/lib/dev-storage-keys";

const PENDING_WINDOW_MS = 2 * 60 * 60 * 1000;

export interface SaveSignupWelcomeDetails {
  firstName?: string;
  specialistId?: string;
  specialistName?: string;
}

interface PendingWelcome extends SaveSignupWelcomeDetails {
  email: string;
  at: number;
}

function readPending(): PendingWelcome | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SAVE_SIGNUP_WELCOME_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingWelcome>;
    if (typeof parsed.email !== "string" || typeof parsed.at !== "number") {
      return null;
    }
    return {
      email: parsed.email.trim().toLowerCase(),
      at: parsed.at,
      firstName:
        typeof parsed.firstName === "string" ? parsed.firstName.trim() : "",
      specialistId:
        typeof parsed.specialistId === "string"
          ? parsed.specialistId.trim()
          : "",
      specialistName:
        typeof parsed.specialistName === "string"
          ? parsed.specialistName.trim()
          : "",
    };
  } catch {
    return null;
  }
}

function writePending(email: string, details?: SaveSignupWelcomeDetails): void {
  if (typeof window === "undefined") return;
  const to = email.trim().toLowerCase();
  if (!to.includes("@")) return;
  const current = readPending();
  const same = current?.email === to ? current : null;
  try {
    const payload: PendingWelcome = {
      email: to,
      at: Date.now(),
      firstName: details?.firstName?.trim() || same?.firstName || "",
      specialistId: details?.specialistId?.trim() || same?.specialistId || "",
      specialistName:
        details?.specialistName?.trim() || same?.specialistName || "",
    };
    window.localStorage.setItem(
      SAVE_SIGNUP_WELCOME_PENDING_KEY,
      JSON.stringify(payload)
    );
  } catch {
    /* ignore quota */
  }
}

function clearPending(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SAVE_SIGNUP_WELCOME_PENDING_KEY);
  } catch {
    /* ignore quota */
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/** Account was just created from the save-heart signup. Later saves do not set this. */
export function markSaveSignupWelcomePending(
  email: string,
  details?: SaveSignupWelcomeDetails
): void {
  writePending(email, details);
}

/**
 * True when this signed-in email just created an account by saving a specialist.
 * Existing accounts never have the flag, so later saves do not send mail.
 */
export function peekSaveSignupWelcomePending(email: string): boolean {
  const pending = readPending();
  if (!pending) return false;
  if (Date.now() - pending.at > PENDING_WINDOW_MS) {
    clearPending();
    return false;
  }
  return pending.email === email.trim().toLowerCase();
}

/** Drop the flag when save signup did not create an account. */
export function clearSaveSignupWelcomePending(email: string): void {
  if (!peekSaveSignupWelcomePending(email)) return;
  clearPending();
}

/** Consume the one-time flag. Returns false when this email did not just sign up to save. */
export function takeSaveSignupWelcomePending(email: string): boolean {
  if (!peekSaveSignupWelcomePending(email)) return false;
  clearPending();
  return true;
}

let sendInFlightFor: string | null = null;

/**
 * Welcome for the account created by saving a specialist.
 * The pending flag stays until this request succeeds, so a missed send can retry.
 * A previous welcome in this browser does not block it.
 */
export async function sendSaveSignupWelcome(input: {
  email: string;
  firstName?: string | null;
  specialistName?: string;
  specialistId?: string;
}): Promise<void> {
  if (typeof window === "undefined") return;
  const email = input.email.trim().toLowerCase();
  if (!peekSaveSignupWelcomePending(email)) return;
  if (sendInFlightFor === email) return;

  const pending = readPending();
  const specialistId =
    input.specialistId?.trim() || pending?.specialistId || "";
  const specialistName =
    input.specialistName?.trim() || pending?.specialistName || "";
  const firstName =
    input.firstName?.trim() || pending?.firstName || "";
  if (!specialistId) return;

  sendInFlightFor = email;
  clearPending();
  const restore = () => {
    writePending(email, { firstName, specialistId, specialistName });
  };

  try {
    let response: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) await delay(700 * attempt);
      response = await fetch("/api/email/client-save-welcome", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          specialistName,
          specialistId,
        }),
      });
      if (response.ok) break;
      if (response.status !== 401 && response.status !== 502 && response.status !== 503) {
        break;
      }
    }
    if (!response?.ok) {
      console.warn("[SMOAC EMAIL] Save signup welcome was not sent", {
        status: response?.status ?? 0,
      });
      restore();
      return;
    }
    window.localStorage.setItem(
      `${CLIENT_WELCOME_EMAIL_SENT_PREFIX}${email}`,
      "1"
    );
  } catch (error) {
    console.warn("[SMOAC EMAIL] Save signup welcome was not sent", error);
    restore();
  } finally {
    if (sendInFlightFor === email) sendInFlightFor = null;
  }
}
