import {
  CLIENT_WELCOME_EMAIL_SENT_PREFIX,
  INQUIRY_SIGNUP_WELCOME_PENDING_KEY,
} from "@/lib/dev-storage-keys";

const PENDING_WINDOW_MS = 2 * 60 * 60 * 1000;

interface PendingWelcome {
  email: string;
  at: number;
}

function readPending(): PendingWelcome | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(INQUIRY_SIGNUP_WELCOME_PENDING_KEY);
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

/** Account was just created from an inquiry. The welcome waits until that inquiry sends. */
export function markInquirySignupWelcomePending(email: string): void {
  if (typeof window === "undefined") return;
  const to = email.trim().toLowerCase();
  if (!to.includes("@")) return;
  try {
    const payload: PendingWelcome = { email: to, at: Date.now() };
    window.localStorage.setItem(
      INQUIRY_SIGNUP_WELCOME_PENDING_KEY,
      JSON.stringify(payload)
    );
  } catch {
    /* ignore quota */
  }
}

/**
 * After the inquiry that created the account actually sends, welcome them
 * and include that request. Existing accounts never have the pending flag.
 */
export async function sendInquirySignupWelcomeIfPending(input: {
  email: string;
  firstName?: string | null;
  specialistName: string;
  specialistId?: string;
  message: string;
  inquiryAction?: string;
  inquiryTopics?: string[];
  conversationId?: string;
}): Promise<void> {
  if (typeof window === "undefined") return;
  const email = input.email.trim().toLowerCase();
  const pending = readPending();
  if (!pending || pending.email !== email) return;
  if (Date.now() - pending.at > PENDING_WINDOW_MS) {
    try {
      window.localStorage.removeItem(INQUIRY_SIGNUP_WELCOME_PENDING_KEY);
    } catch {
      /* ignore */
    }
    return;
  }

  try {
    window.localStorage.removeItem(INQUIRY_SIGNUP_WELCOME_PENDING_KEY);
  } catch {
    return;
  }

  try {
    const response = await fetch("/api/email/client-inquiry-welcome", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: input.firstName ?? "",
        specialistName: input.specialistName,
        specialistId: input.specialistId ?? "",
        message: input.message,
        inquiryAction: input.inquiryAction ?? "",
        inquiryTopics: input.inquiryTopics ?? [],
        conversationId: input.conversationId ?? "",
      }),
    });
    if (!response.ok) {
      markInquirySignupWelcomePending(email);
      return;
    }
    window.localStorage.setItem(
      `${CLIENT_WELCOME_EMAIL_SENT_PREFIX}${email}`,
      "1"
    );
  } catch {
    markInquirySignupWelcomePending(email);
  }
}
