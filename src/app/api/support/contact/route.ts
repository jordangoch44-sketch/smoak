import { NextResponse } from "next/server";
import { sendOutboundEmail } from "@/lib/email/email-transport";
import {
  clientAddress,
  takeFormRateLimit,
} from "@/lib/security/form-rate-limit";
import {
  buildSupportContactEmail,
  validateSupportContact,
} from "@/lib/support/support-contact";

export const runtime = "nodejs";

/**
 * Help Center form. The support inbox is chosen here, not in the browser.
 */
export async function POST(request: Request) {
  const rate = takeFormRateLimit({
    key: `support:${clientAddress(request)}`,
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, message: "Too many messages. Try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request." },
      { status: 400 }
    );
  }

  const record =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const validated = validateSupportContact({
    name: record.name,
    email: record.email,
    message: record.message,
    subject: record.subject,
    companyWebsite: record.companyWebsite,
  });

  if (!validated.ok) {
    return NextResponse.json(validated, { status: 400 });
  }
  if ("ignored" in validated) {
    return NextResponse.json({ ok: true });
  }

  const mail = buildSupportContactEmail(validated.value);
  const sent = await sendOutboundEmail({
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    replyTo: mail.replyTo,
    kind: mail.kind,
  });

  if (!sent.success) {
    return NextResponse.json(
      { ok: false, message: "Could not send your message. Try again." },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
