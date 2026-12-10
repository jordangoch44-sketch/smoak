import { SUPPORT_EMAIL } from "@/lib/site-contact";

export interface SupportContactInput {
  name: string;
  email: string;
  message: string;
  subject?: string;
}

export type SupportContactValidation =
  | { ok: true; value: SupportContactInput }
  | { ok: false; message: string };

const NAME_MAX = 80;
const SUBJECT_MAX = 120;
const MESSAGE_MAX = 2000;

export function validateSupportContact(input: {
  name?: unknown;
  email?: unknown;
  message?: unknown;
  subject?: unknown;
  /** Honeypot. A filled value is a bot and must not be delivered. */
  companyWebsite?: unknown;
}): SupportContactValidation | { ok: true; ignored: true } {
  if (typeof input.companyWebsite === "string" && input.companyWebsite.trim()) {
    return { ok: true, ignored: true };
  }

  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email =
    typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const message = typeof input.message === "string" ? input.message.trim() : "";
  const subject =
    typeof input.subject === "string" ? input.subject.trim() : "";

  if (name.length < 1 || name.length > NAME_MAX) {
    return { ok: false, message: "Enter your name." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "Enter a valid email address." };
  }
  if (subject.length > SUBJECT_MAX) {
    return { ok: false, message: "Shorten the subject." };
  }
  if (message.length < 10 || message.length > MESSAGE_MAX) {
    return { ok: false, message: "Write a message of at least a few words." };
  }

  return {
    ok: true,
    value: {
      name,
      email,
      message,
      ...(subject ? { subject } : {}),
    },
  };
}

/** Server-only payload. The recipient is the support inbox, never echoed to the visitor. */
export function buildSupportContactEmail(input: SupportContactInput): {
  to: string;
  replyTo: string;
  kind: "support_contact";
  subject: string;
  text: string;
} {
  const subject = input.subject?.trim()
    ? `SMOAC support: ${input.subject.trim()}`
    : `SMOAC support from ${input.name}`;
  return {
    to: SUPPORT_EMAIL,
    replyTo: input.email,
    kind: "support_contact",
    subject,
    text: `Name: ${input.name}\nEmail: ${input.email}\n\n${input.message}`,
  };
}
