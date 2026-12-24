import { SUPPORT_EMAIL } from "@/lib/site-contact";
import {
  renderEmailDetailRows,
  renderEmailParagraphs,
  renderEmailQuote,
  wrapTransactionalEmailHtml,
  type EmailDetailRow,
} from "@/lib/email/email-html-shell";

export interface SpecialistWelcomeHelpEmailInput {
  specialistName: string;
  specialistEmail?: string | null;
  specialistId: string;
  message: string;
}

/** Support inbox ping when a specialist asks for help in the SMOAC Team thread. */
export function buildSpecialistWelcomeHelpEmail(
  input: SpecialistWelcomeHelpEmailInput
): {
  to: string;
  replyTo?: string;
  kind: "specialist_welcome_help";
  subject: string;
  text: string;
  html: string;
} {
  const name = input.specialistName.trim() || "Specialist";
  const email = input.specialistEmail?.trim().toLowerCase() ?? "";
  const replyTo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
  const specialistId = input.specialistId.trim();
  const message = input.message.trim();

  const text = `A specialist asked for help in the SMOAC Team thread.

Specialist: ${name}
${replyTo ? `Email: ${replyTo}\n` : ""}${specialistId ? `Listing: ${specialistId}\n` : ""}
Message:
${message}

Reply to this email to reach the specialist.`;

  const details: EmailDetailRow[] = [
    { label: "Specialist", value: name },
    ...(replyTo ? [{ label: "Email", value: replyTo }] : []),
    ...(specialistId ? [{ label: "Listing", value: specialistId }] : []),
  ];

  const html = wrapTransactionalEmailHtml({
    preheader: `${name} asked for help`,
    eyebrow: "Specialist help",
    title: `${name} asked for help`,
    bodyHtml: [
      renderEmailParagraphs([
        "A specialist replied in the SMOAC Team thread.",
        "Reply to this email to reach them.",
      ]),
      renderEmailDetailRows(details),
      renderEmailQuote("Message", message),
    ].join(""),
    footerNote: "Sent to the SMOAC support inbox.",
  });

  return {
    to: SUPPORT_EMAIL,
    ...(replyTo ? { replyTo } : {}),
    kind: "specialist_welcome_help",
    subject: `SMOAC specialist help: ${name}`,
    text,
    html,
  };
}
