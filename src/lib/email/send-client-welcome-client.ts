import { CLIENT_WELCOME_EMAIL_SENT_PREFIX } from "@/lib/dev-storage-keys";

/**
 * Asks the server to send the signed-in client's welcome email.
 * The profile page must not build that message — the template names support.
 */
export async function sendClientWelcomeEmail(input: {
  to: string;
  firstName?: string | null;
}): Promise<{ success: boolean }> {
  const to = input.to.trim().toLowerCase();
  if (!to.includes("@") || typeof window === "undefined") {
    return { success: false };
  }

  const key = `${CLIENT_WELCOME_EMAIL_SENT_PREFIX}${to}`;
  try {
    if (window.localStorage.getItem(key) === "1") {
      return { success: true };
    }
  } catch {
    /* ignore quota */
  }

  try {
    const response = await fetch("/api/email/client-welcome", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstName: input.firstName ?? "" }),
    });
    if (!response.ok) return { success: false };
    try {
      window.localStorage.setItem(key, "1");
    } catch {
      /* ignore quota */
    }
    return { success: true };
  } catch {
    return { success: false };
  }
}
