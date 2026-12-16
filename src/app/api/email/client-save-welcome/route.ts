import { NextResponse } from "next/server";
import { sendClientSaveWelcomeEmail } from "@/lib/email/client-save-welcome-email";
import { resolveSpecialistPublicAvatar } from "@/lib/inquiry/inquiry-persist";
import {
  clientAddress,
  takeFormRateLimit,
} from "@/lib/security/form-rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Welcome for a client who just created an account by saving a specialist.
 * The recipient is the signed-in user, not an address from the request.
 * Later saves do not call this route.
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
    key: `save-welcome:${user.id}:${clientAddress(request)}`,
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
  let specialistName = "";
  let specialistId = "";
  try {
    const body = (await request.json()) as {
      firstName?: unknown;
      specialistName?: unknown;
      specialistId?: unknown;
    };
    if (typeof body.firstName === "string") firstName = body.firstName;
    if (typeof body.specialistName === "string") specialistName = body.specialistName;
    if (typeof body.specialistId === "string") specialistId = body.specialistId;
  } catch {
    specialistName = "";
  }

  let specialistAvatarUrl = "";
  try {
    specialistAvatarUrl = await resolveSpecialistPublicAvatar(
      supabase,
      specialistId
    );
  } catch (error) {
    console.warn("[SMOAC EMAIL] Specialist photo lookup failed", error);
  }

  const sent = await sendClientSaveWelcomeEmail({
    to: email,
    firstName,
    specialistName,
    specialistId,
    specialistAvatarUrl,
  });
  if (!sent.success) {
    return NextResponse.json(
      { ok: false, message: "Could not send your message. Try again." },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
