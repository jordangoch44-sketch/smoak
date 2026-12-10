import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiUser } from "@/lib/admin-api-auth";
import { parseSpecialistListAnalyticsWindow } from "@/lib/admin-specialist-list-analytics";
import { loadSpecialistListAnalytics } from "@/lib/admin-specialist-list-analytics-service";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

/** One activity row per specialist for the admin list (7d default, or 30d). */
export async function GET(request: NextRequest) {
  const admin = await requireAdminApiUser();
  if (!admin) {
    return NextResponse.json(
      { ok: false, message: "Admin access required." },
      { status: 403 }
    );
  }

  const supabase = createSupabaseServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const window = parseSpecialistListAnalyticsWindow(
    new URL(request.url).searchParams.get("window")
  );

  try {
    const rows = await loadSpecialistListAnalytics(supabase, window);
    return NextResponse.json({ ok: true, window, rows });
  } catch (error) {
    console.error("[SMOAC admin] specialist list analytics failed:", error);
    return NextResponse.json(
      { ok: false, message: "Could not load specialist activity." },
      { status: 500 }
    );
  }
}
