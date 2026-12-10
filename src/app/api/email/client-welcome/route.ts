import { NextResponse } from "next/server";
import { sendClientWelcomeEmail } from "@/lib/email/confirmation-email-service";
import {
  clientAddress,
  takeFormRateLimit,
} from "@/lib/security/form-rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Welcome mail for a new client account. The recipient is the signed-in user.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: "Authentication is not available." },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const email = user?.email?.trim().toLowerCase() ?? "";
  if (!user || !email.includes("@")) {
    return NextResponse.json(
      { ok: false, message: "Sign in to continue." },
      { status: 401 }
    );
  }

  const rate = takeFormRateLimit({
    key: `welcome:${user.id}:${clientAddress(request)}`,
    limit: 3,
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

  let firstName = "";
  try {
    const body = (await request.json()) as { firstName?: unknown };
    if (typeof body.firstName === "string") {
      firstName = body.firstName.replace(/[\u0000-\u001F]/g, "").trim().slice(0, 80);
    }
  } catch {
    firstName = "";
  }

  const sent = await sendClientWelcomeEmail({ to: email, firstName });
  if (!sent.success) {
    return NextResponse.json(
      { ok: false, message: "Could not send your message. Try again." },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
