import { NextResponse } from "next/server";
import { createSupabaseAnonServerClient } from "@/lib/supabase/anon-server";

export const runtime = "nodejs";

const EVENT_TYPES = new Set([
  "page_view",
  "page_exit",
  "onboarding_started",
  "onboarding_step_viewed",
  "onboarding_step_completed",
  "onboarding_completed",
  "profile_published",
  "signup_completed",
  "specialist_landing_view",
  "specialist_landing_cta_click",
]);

function clamp(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function clampInt(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampDuration(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(86400, Math.max(0, Math.round(value)));
}

/**
 * First-party product-event ingest — keeps Safari traffic same-origin.
 * Anonymous events only; the product_events RLS policy enforces the same
 * vocabulary and size limits at the database.
 */
export async function POST(request: Request) {
  const supabase = createSupabaseAnonServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const eventType = clamp(body.event_type, 40);
  const sessionId = clamp(body.session_id, 100);
  if (!eventType || !EVENT_TYPES.has(eventType) || !sessionId || sessionId.length < 8) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const userType =
    body.user_type === "specialist" || body.user_type === "consumer"
      ? body.user_type
      : null;

  const { error } = await supabase.from("product_events").insert({
    event_type: eventType,
    user_type: userType,
    session_id: sessionId,
    path: clamp(body.path, 300),
    step_id: clamp(body.step_id, 80),
    step_index: clampInt(body.step_index, 0, 100),
    duration_seconds: clampDuration(body.duration_seconds),
    utm_source: clamp(body.utm_source, 100),
    utm_campaign: clamp(body.utm_campaign, 150),
  });

  if (error) {
    console.warn("[SMOAC analytics] event insert failed:", error.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
