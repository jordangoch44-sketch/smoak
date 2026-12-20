import { NextResponse } from "next/server";
import {
  analyticsNoStoreHeaders,
  analyticsTokensMatch,
  bearerTokenFromHeader,
  buildAdminReadonlyAnalytics,
  parseAnalyticsDays,
  readAnalyticsApiToken,
} from "@/lib/admin-readonly-analytics";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  clientAddress,
  takeFormRateLimit,
} from "@/lib/security/form-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>
) {
  return NextResponse.json(body, {
    status,
    headers: { ...analyticsNoStoreHeaders(), ...extraHeaders },
  });
}

/**
 * Aggregate-only site metrics for an external assistant.
 * Auth: Authorization: Bearer <ANALYTICS_API_TOKEN>
 */
export async function GET(request: Request) {
  const expected = readAnalyticsApiToken();
  if (!expected) {
    return json({ ok: false, message: "Analytics API is not configured." }, 503);
  }

  const rate = takeFormRateLimit({
    key: `analytics:${clientAddress(request)}`,
    limit: 30,
    windowMs: 10 * 60 * 1000,
  });
  if (!rate.ok) {
    return json(
      { ok: false, message: "Too many requests." },
      429,
      { "Retry-After": String(rate.retryAfterSeconds) }
    );
  }

  const provided = bearerTokenFromHeader(request.headers.get("authorization"));
  if (!provided || !analyticsTokensMatch(provided, expected)) {
    return json({ ok: false, message: "Unauthorized." }, 401);
  }

  const supabase = createSupabaseServiceClient();
  if (!supabase) {
    return json({ ok: false, message: "Analytics data is unavailable." }, 503);
  }

  const days = parseAnalyticsDays(new URL(request.url).searchParams.get("days"));

  try {
    const payload = await buildAdminReadonlyAnalytics(supabase, days);
    return json(payload, 200);
  } catch (err: unknown) {
    console.error("[SMOAC API] analytics error:", err);
    return json({ ok: false, message: "Failed to generate analytics." }, 500);
  }
}
