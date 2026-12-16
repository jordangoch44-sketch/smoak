import {
  CLIENT_WELCOME_EMAIL_SENT_PREFIX,
  SAVE_SIGNUP_WELCOME_PENDING_KEY,
} from "@/lib/dev-storage-keys";

const PENDING_WINDOW_MS = 2 * 60 * 60 * 1000;

interface PendingWelcome {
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
    return { email: parsed.email.trim().toLowerCase(), at: parsed.at };
  } catch {
    return null;
  }
}

function writePending(email: string): void {
  if (typeof window === "undefined") return;
  const to = email.trim().toLowerCase();
  if (!to.includes("@")) return;
  try {
    const payload: PendingWelcome = { email: to, at: Date.now() };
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

/** Account was just created from the save-heart signup. Later saves do not set this. */
export function markSaveSignupWelcomePending(email: string): void {
  writePending(email);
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

/** Consume the one-time flag. Returns false when this email did not just sign up to save. */
export function takeSaveSignupWelcomePending(email: string): boolean {
  if (!peekSaveSignupWelcomePending(email)) return false;
  clearPending();
  return true;
}

/**
 * Welcome for the account created by saving a specialist.
 * Call only after `takeSaveSignupWelcomePending` succeeds.
 */
export async function sendSaveSignupWelcome(input: {
  email: string;
  firstName?: string | null;
  specialistName: string;
  specialistId: string;
}): Promise<void> {
  if (typeof window === "undefined") return;
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@") || !input.specialistId.trim()) return;

  const sentKey = `${CLIENT_WELCOME_EMAIL_SENT_PREFIX}${email}`;
  try {
    if (window.localStorage.getItem(sentKey) === "1") return;
  } catch {
    /* ignore quota */
  }

  try {
    const response = await fetch("/api/email/client-save-welcome", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: input.firstName ?? "",
        specialistName: input.specialistName,
        specialistId: input.specialistId,
      }),
    });
    if (!response.ok) return;
    window.localStorage.setItem(sentKey, "1");
  } catch {
    /* The saved card already played. A later save must not send this again. */
  }
}
