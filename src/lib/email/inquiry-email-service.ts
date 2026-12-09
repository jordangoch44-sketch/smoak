import type { ConfirmationEmailResult } from "@/lib/email/confirmation-email-service";
import { dispatchTransactionalEmail } from "@/lib/email/email-transport";
import {
  renderEmailDetailRows,
  renderEmailParagraphs,
  renderEmailQuote,
  wrapTransactionalEmailHtml,
  type EmailDetailRow,
} from "@/lib/email/email-html-shell";
import { displayInquiryMessageBody } from "@/lib/inquiry/inquiry-message-body";
import {
  labelsForInquiryTopics,
  labelForInquiryAction,
  type InquiryActionId,
} from "@/lib/inquiry-options";

export interface InquiryReceivedEmailInput {
  to: string;
  kind: "inquiry_client" | "inquiry_specialist";
  recipientFirstName: string;
  senderName: string;
  /** Public https photo for the sender — shown left of their name in From. */
  senderAvatarUrl?: string;
  message: string;
  threadPath: string;
  /**
   * The sender’s SMOAC account email. Renders “Email … directly” as a
   * mailto draft. Omitted when we don’t have a real address.
   */
  directEmail?: string;
  /**
   * smoac.com page that opens the draft. Prefer this over a mailto in the
   * message so Yahoo does not see an outside address in the email.
   */
  directMailUrl?: string;
  inquiryAction?: InquiryActionId;
  inquiryTopics?: string[];
}

function mailbox(value: string | undefined): string {
  const email = value?.trim().toLowerCase() ?? "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

/** New message draft addressed to the other person’s SMOAC account email. */
export function inquiryDirectMailto(email: string, senderName: string): string {
  const to = mailbox(email);
  if (!to) return "";
  const name = senderName.trim() || "you";
  const subject = encodeURIComponent(`Message for ${name}`);
  return `mailto:${to}?subject=${subject}`;
}

/** Subject, text, and HTML for an inquiry notification. Does not send. */
export function buildInquiryReceivedEmail(input: InquiryReceivedEmailInput): {
  to: string;
  subject: string;
  text: string;
  html: string;
} {
    const recipient = input.recipientFirstName.trim() || "there";
    const sender = input.senderName.trim() || "Someone";
    const message = displayInquiryMessageBody(input.message);
    const action =
      input.inquiryAction != null
        ? labelForInquiryAction(input.inquiryAction)
        : "";
    const topics = labelsForInquiryTopics(input.inquiryTopics ?? []);
    const topicText = topics.length > 0 ? topics.join(", ") : "";
    const isSpecialist = input.kind === "inquiry_specialist";
    const directEmail = mailbox(input.directEmail);
    const directMailUrl = input.directMailUrl?.trim() ?? "";
    const directHref =
      directMailUrl || (directEmail ? inquiryDirectMailto(directEmail, sender) : "");
    const directLabel = isSpecialist
      ? "Email client directly"
      : "Email specialist directly";

    const text = `Hi ${recipient},

${sender} sent you a new message on SMOAC.

${action ? `Inquiry: ${action}\n` : ""}${topicText ? `Topics: ${topicText}\n` : ""}${
      message ? `\nMessage:\n${message}\n` : ""
    }
Open conversation in SMOAC: ${input.threadPath}
${directHref ? `\n${directLabel}: ${directHref}\n` : ""}
A direct email stays in your inbox. It does not appear in the SMOAC thread.

SMOAC`;

    const bodyHtml = [
      renderEmailParagraphs([
        `Hi ${recipient},`,
        `${sender} sent you a new message on SMOAC. Open the conversation in SMOAC, or email them from your own inbox.`,
      ]),
      renderEmailDetailRows(
        [
          {
            label: "From",
            value: sender,
            imageUrl: input.senderAvatarUrl,
          },
          action ? { label: "Inquiry", value: action } : null,
          topicText ? { label: "Topics", value: topicText } : null,
        ].filter((row): row is EmailDetailRow => row != null)
      ),
      renderEmailQuote("Message", message),
    ].join("");

    const html = wrapTransactionalEmailHtml({
      preheader: `New message from ${sender}`,
      eyebrow: isSpecialist ? "New client message" : "New specialist message",
      title: `${sender} sent a message`,
      bodyHtml,
      cta: {
        label: "Open conversation in SMOAC",
        href: input.threadPath,
      },
      secondaryCta: directHref
        ? {
            label: directLabel,
            href: directHref,
          }
        : undefined,
      footerNote: directHref
        ? `“${directLabel}” opens on SMOAC, then starts a new draft to ${sender}. That message stays in your inbox and does not appear in the SMOAC thread.`
        : "Open the conversation in SMOAC to reply.",
    });

    return {
      to: input.to.trim().toLowerCase(),
      subject: `New SMOAC message from ${sender}`,
      text,
      html,
    };
}

/** Notify the recipient that a new SMOAC thread message is waiting. */
export async function sendInquiryMessageReceivedEmail(
  input: InquiryReceivedEmailInput
): Promise<ConfirmationEmailResult> {
  try {
    const built = buildInquiryReceivedEmail(input);
    return await dispatchTransactionalEmail({
      ...built,
      kind: input.kind,
    });
  } catch (error) {
    console.warn("[SMOAC EMAIL] Inquiry message notify failed", error);
    return { success: false };
  }
}
