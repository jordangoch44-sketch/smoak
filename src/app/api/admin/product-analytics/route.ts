import { NextResponse } from "next/server";
import { loadProductAnalytics } from "@/lib/admin-product-analytics";
import { parseAdminTrafficRangeDays } from "@/lib/admin-traffic-range";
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

/** Onboarding funnel + page analytics for the last 7, 30, or 90 Pacific days. */
export async function GET(request: Request) {
  const supabase = await requireAdminSupabase();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: "Admin access required." },
      { status: 403 }
    );
  }

  const days = parseAdminTrafficRangeDays(
    new URL(request.url).searchParams.get("days")
  );
  const analytics = await loadProductAnalytics(supabase, days);
  if (!analytics) {
    return NextResponse.json(
      { ok: false, message: "Product analytics for that range could not be read." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, analytics });
}
