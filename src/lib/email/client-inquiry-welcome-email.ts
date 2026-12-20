import { CLIENT_DASHBOARD_PATH } from "@/lib/auth-routes";
import { inquiryThreadHref } from "@/lib/inquiry/inquiry-paths";
import { displayInquiryMessageBody } from "@/lib/inquiry/inquiry-message-body";
import {
  INQUIRY_MESSAGE_MAX_LENGTH,
  isInquiryActionId,
  labelForInquiryAction,
  labelsForInquiryTopics,
  type InquiryActionId,
} from "@/lib/inquiry-options";
import { dispatchTransactionalEmail } from "@/lib/email/email-transport";
import {
  emailAbsoluteUrl,
  renderEmailDetailRows,
  renderEmailParagraphs,
  renderEmailQuote,
  wrapTransactionalEmailHtml,
  type EmailDetailRow,
} from "@/lib/email/email-html-shell";
import type { ConfirmationEmailResult } from "@/lib/email/confirmation-email-service";

export interface ClientInquiryWelcomeEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface ClientInquiryWelcomeContent {
  to: string;
  firstName: string;
  specialistName: string;
  /** Public https profile photo, shown left of the business name. */
  specialistAvatarUrl?: string;
  message: string;
  inquiryActionLabel?: string;
  topicLabels: string[];
  threadUrl: string;
}

function firstName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0] ?? "there";
}

/** Welcome for a client who just created an account by sending an inquiry. */
export function buildClientInquiryWelcomeEmail(
  input: ClientInquiryWelcomeContent
): ClientInquiryWelcomeEmail {
  const recipient = firstName(input.firstName);
  const specialist = input.specialistName.trim() || "the specialist";
  const request = displayInquiryMessageBody(input.message);
  const topics = input.topicLabels.filter((label) => label.trim());
  const action = input.inquiryActionLabel?.trim() ?? "";

  const detailLines = [
    `To: ${specialist}`,
    action ? `Inquiry: ${action}` : "",
    topics.length > 0 ? `Topics: ${topics.join(", ")}` : "",
  ].filter(Boolean);

  const text = `Hi ${recipient},

Welcome to SMOAC. Your account is ready, and ${specialist} has the request you just sent.

${detailLines.join("\n")}
${request ? `\nYour request:\n${request}\n` : ""}
View your message: ${input.threadUrl}

Sign back in anytime with this email and the password you just created. ${specialist} will reply in SMOAC.

SMOAC`;

  const rows: EmailDetailRow[] = [
    {
      label: "To",
      value: specialist,
      imageUrl: input.specialistAvatarUrl,
    },
    action ? { label: "Inquiry", value: action } : null,
    topics.length > 0 ? { label: "Topics", value: topics.join(", ") } : null,
  ].filter((row): row is EmailDetailRow => row != null);

  const html = wrapTransactionalEmailHtml({
    preheader: `${specialist} has the request you just sent`,
    eyebrow: "Welcome",
    title: "You’re in",
    bodyHtml: [
      renderEmailParagraphs([
        `Hi ${recipient},`,
        `Welcome to SMOAC. Your account is ready, and ${specialist} has the request you just sent.`,
      ]),
      renderEmailDetailRows(rows),
      request ? renderEmailQuote("Your request", request) : "",
    ].join(""),
    cta: {
      label: "View your message",
      href: input.threadUrl,
    },
    footerNote: `Sign back in anytime with this email and the password you just created. ${specialist} will reply in SMOAC.`,
  });

  return {
    to: input.to.trim().toLowerCase(),
    subject: `Welcome to SMOAC — ${specialist} has your request`,
    text,
    html,
  };
}

function cleanLine(value: string, max: number): string {
  return value.replace(/[\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanMessage(value: string): string {
  const kept = value
    .replace(/\r\n/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim()
    .slice(0, INQUIRY_MESSAGE_MAX_LENGTH);
  return displayInquiryMessageBody(kept);
}

function conversationPath(conversationId: string | undefined): string {
  const id = conversationId?.trim() ?? "";
  if (/^[A-Za-z0-9_-]{8,80}$/.test(id)) {
    return inquiryThreadHref("client", id);
  }
  return `${CLIENT_DASHBOARD_PATH}?tab=messages`;
}

/** Sends the inquiry welcome. Recipient is chosen by the caller (the signed-in account). */
export async function sendClientInquiryWelcomeEmail(input: {
  to: string;
  firstName?: string | null;
  specialistName: string;
  specialistAvatarUrl?: string;
  message: string;
  inquiryAction?: string;
  inquiryTopics?: string[];
  conversationId?: string;
}): Promise<ConfirmationEmailResult> {
  const to = input.to.trim().toLowerCase();
  const specialistName = cleanLine(input.specialistName, 80);
  if (!to.includes("@") || !specialistName) {
    return { success: false };
  }

  const action = isInquiryActionId(input.inquiryAction ?? "")
    ? labelForInquiryAction(input.inquiryAction as InquiryActionId)
    : "";
  const built = buildClientInquiryWelcomeEmail({
    to,
    firstName: cleanLine(input.firstName ?? "", 80),
    specialistName,
    specialistAvatarUrl: input.specialistAvatarUrl?.trim() ?? "",
    message: cleanMessage(input.message),
    inquiryActionLabel: action,
    topicLabels: labelsForInquiryTopics(input.inquiryTopics ?? []),
    threadUrl: emailAbsoluteUrl(conversationPath(input.conversationId)),
  });

  try {
    return await dispatchTransactionalEmail({
      ...built,
      kind: "client_inquiry_welcome",
    });
  } catch (error) {
    console.warn("[SMOAC EMAIL] Inquiry signup welcome failed", error);
    return { success: false };
  }
}
