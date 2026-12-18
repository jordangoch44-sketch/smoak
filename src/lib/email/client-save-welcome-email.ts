import { CLIENT_DASHBOARD_PATH } from "@/lib/auth-routes";
import { dispatchTransactionalEmail } from "@/lib/email/email-transport";
import {
  emailAbsoluteUrl,
  renderEmailDetailRows,
  renderEmailParagraphs,
  wrapTransactionalEmailHtml,
  type EmailDetailRow,
} from "@/lib/email/email-html-shell";
import type { ConfirmationEmailResult } from "@/lib/email/confirmation-email-service";

export interface ClientSaveWelcomeEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface ClientSaveWelcomeContent {
  to: string;
  firstName: string;
  specialistName: string;
  /** Public https profile photo, shown beside the specialist name. */
  specialistAvatarUrl?: string;
  profileUrl: string;
}

function firstName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0] ?? "there";
}

/** Welcome for a client who just created an account by saving a specialist. */
export function buildClientSaveWelcomeEmail(
  input: ClientSaveWelcomeContent
): ClientSaveWelcomeEmail {
  const recipient = firstName(input.firstName);
  const specialist = input.specialistName.trim() || "this specialist";
  const dashboardUrl = emailAbsoluteUrl(CLIENT_DASHBOARD_PATH);

  const text = `Hi ${recipient},

Welcome to SMOAC — your account is ready.

You saved ${specialist}.

Browse vetted wellness specialists near you, save favorites, and send inquiries when you’re ready to connect.

View ${specialist}: ${input.profileUrl}
Your dashboard: ${dashboardUrl}

Glad you’re here,
SMOAC`;

  const rows: EmailDetailRow[] = [
    {
      label: "Saved",
      value: specialist,
      imageUrl: input.specialistAvatarUrl,
    },
  ];

  const html = wrapTransactionalEmailHtml({
    preheader: `You saved ${specialist}`,
    eyebrow: "Welcome",
    title: "You’re in",
    bodyHtml: [
      renderEmailParagraphs([
        `Hi ${recipient},`,
        "Welcome to SMOAC — your account is ready.",
        `You saved ${specialist}.`,
        "Browse vetted wellness specialists near you, save favorites, and send inquiries when you’re ready to connect.",
      ]),
      renderEmailDetailRows(rows),
    ].join(""),
    cta: {
      label: `View ${specialist}`,
      href: input.profileUrl,
    },
    footerNote: "You can edit your profile anytime from your dashboard.",
  });

  return {
    to: input.to.trim().toLowerCase(),
    subject: `Welcome to SMOAC — you saved ${specialist}`,
    text,
    html,
  };
}

function cleanLine(value: string, max: number): string {
  return value.replace(/[\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Sends the save-signup welcome. Recipient is the signed-in account. */
export async function sendClientSaveWelcomeEmail(input: {
  to: string;
  firstName?: string | null;
  specialistName: string;
  specialistId: string;
  specialistAvatarUrl?: string;
}): Promise<ConfirmationEmailResult> {
  const to = input.to.trim().toLowerCase();
  const specialistName = cleanLine(input.specialistName, 80) || "this specialist";
  const specialistId = cleanLine(input.specialistId, 120);
  if (!to.includes("@") || !specialistId) {
    return { success: false };
  }

  const built = buildClientSaveWelcomeEmail({
    to,
    firstName: cleanLine(input.firstName ?? "", 80),
    specialistName,
    specialistAvatarUrl: input.specialistAvatarUrl?.trim() ?? "",
    profileUrl: emailAbsoluteUrl(`/trainers/${encodeURIComponent(specialistId)}`),
  });

  try {
    return await dispatchTransactionalEmail({
      ...built,
      kind: "client_save_welcome",
    });
  } catch (error) {
    console.warn("[SMOAC EMAIL] Save signup welcome failed", error);
    return { success: false };
  }
}
