import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { dispatchTransactionalEmail } from "@/lib/email/email-transport";
import {
  renderEmailParagraphs,
  wrapTransactionalEmailHtml,
} from "@/lib/email/email-html-shell";
import { getAuthSiteOrigin } from "@/lib/auth/site-origin";

const GENERIC_SENT =
  "If an account exists for that email, a reset link has been sent.";

function passwordResetRedirect(): string {
  const origin = getAuthSiteOrigin();
  if (!origin) return "https://smoac.com/login/reset-password";
  try {
    const { hostname } = new URL(origin);
    const privateHost =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname.endsWith(".local") ||
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(hostname);
    if (privateHost) return "https://smoac.com/login/reset-password";
  } catch {
    return "https://smoac.com/login/reset-password";
  }
  return `${origin.replace(/\/$/, "")}/login/reset-password`;
}

/**
 * Supabase's own recovery mailer is failing, so the link is built with the
 * admin API and delivered through SMOAC email.
 */
export async function sendPasswordResetLink(email: string): Promise<{
  ok: boolean;
  message: string;
}> {
  const trimmed = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return { ok: false, message: "Enter a valid email address." };
  }

  const service = createSupabaseServiceClient();
  if (!service) {
    return { ok: false, message: "Password reset is not available right now." };
  }

  const redirectTo = passwordResetRedirect();
  const { data, error } = await service.auth.admin.generateLink({
    type: "recovery",
    email: trimmed,
    options: { redirectTo },
  });

  if (error || !data?.properties?.action_link) {
    const missing =
      error &&
      /not found|user with this email/i.test(error.message);
    if (missing) return { ok: true, message: GENERIC_SENT };
    console.warn("[SMOAC EMAIL] recovery link failed", error?.message);
    return {
      ok: false,
      message: "Could not send the reset email. Try again in a moment.",
    };
  }

  const link = data.properties.action_link;
  const text = `Reset your SMOAC password

We received a request to reset the password for ${trimmed}.

Choose a new password: ${link}

If you didn’t request this, you can ignore this email.

SMOAC`;

  const html = wrapTransactionalEmailHtml({
    preheader: "Choose a new SMOAC password",
    eyebrow: "Password reset",
    title: "Choose a new password",
    bodyHtml: renderEmailParagraphs([
      "We received a request to reset your SMOAC password.",
      "Use the button below to choose a new one. If you didn’t request this, you can ignore this email.",
    ]),
    cta: { label: "Reset password", href: link },
    footerNote: "This link expires shortly and can only be used once.",
  });

  const sent = await dispatchTransactionalEmail({
    to: trimmed,
    subject: "Reset your SMOAC password",
    text,
    html,
    kind: "password_reset",
  });

  if (!sent.success || sent.mode !== "resend") {
    return {
      ok: false,
      message: "Could not send the reset email. Try again in a moment.",
    };
  }

  return { ok: true, message: GENERIC_SENT };
}
