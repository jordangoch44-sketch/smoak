import { NextResponse } from "next/server";
import { sendClientInquiryWelcomeEmail } from "@/lib/email/client-inquiry-welcome-email";
import { resolveSpecialistPublicAvatar } from "@/lib/inquiry/inquiry-persist";
import {
  clientAddress,
  takeFormRateLimit,
} from "@/lib/security/form-rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Welcome for a client who just created an account by sending an inquiry.
 * The recipient is the signed-in user, not an address from the request.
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
    key: `inquiry-welcome:${user.id}:${clientAddress(request)}`,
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
  let message = "";
  let inquiryAction = "";
  let inquiryTopics: string[] = [];
  let conversationId = "";
  try {
    const body = (await request.json()) as {
      firstName?: unknown;
      specialistName?: unknown;
      specialistId?: unknown;
      message?: unknown;
      inquiryAction?: unknown;
      inquiryTopics?: unknown;
      conversationId?: unknown;
    };
    if (typeof body.firstName === "string") firstName = body.firstName;
    if (typeof body.specialistName === "string") specialistName = body.specialistName;
    if (typeof body.specialistId === "string") specialistId = body.specialistId;
    if (typeof body.message === "string") message = body.message;
    if (typeof body.inquiryAction === "string") inquiryAction = body.inquiryAction;
    if (typeof body.conversationId === "string") conversationId = body.conversationId;
    if (Array.isArray(body.inquiryTopics)) {
      inquiryTopics = body.inquiryTopics.filter(
        (topic): topic is string => typeof topic === "string"
      );
    }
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

  const sent = await sendClientInquiryWelcomeEmail({
    to: email,
    firstName,
    specialistName,
    specialistAvatarUrl,
    message,
    inquiryAction,
    inquiryTopics,
    conversationId,
  });
  if (!sent.success) {
    return NextResponse.json(
      { ok: false, message: "Could not send your message. Try again." },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
