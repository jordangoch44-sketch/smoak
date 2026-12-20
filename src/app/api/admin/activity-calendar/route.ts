import { NextResponse } from "next/server";
import { ADMIN_CALENDAR_MONTH_DAYS } from "@/lib/admin-activity-calendar";
import { loadAdminActivityCalendar } from "@/lib/admin-traffic-range";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAdminAppRole } from "@/types/auth-roles";

async function requireAdminSupabase() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: roleRow } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!roleRow || !isAdminAppRole(String(roleRow.role))) return null;
  return supabase;
}

/** Per-day views and clicks for the overview's 30-day calendar. */
export async function GET(request: Request) {
  const supabase = await requireAdminSupabase();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: "Admin access required." },
      { status: 403 }
    );
  }

  const raw = new URL(request.url).searchParams.get("days");
  if (raw !== String(ADMIN_CALENDAR_MONTH_DAYS)) {
    return NextResponse.json(
      { ok: false, message: "That calendar length is not available." },
      { status: 400 }
    );
  }

  const activity = await loadAdminActivityCalendar(
    supabase,
    ADMIN_CALENDAR_MONTH_DAYS
  );
  if (!activity) {
    return NextResponse.json(
      { ok: false, message: "That calendar could not be read." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, activity });
}
