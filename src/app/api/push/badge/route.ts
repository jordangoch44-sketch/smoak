import { NextResponse } from "next/server";
import { syncInquiryAppBadge } from "@/lib/push/inquiry-push";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Refresh the home-screen badge from unread inquiry threads. */
export async function POST() {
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
  if (!user) {
    return NextResponse.json(
      { ok: false, message: "Sign in to update notifications." },
      { status: 401 }
    );
  }

  const { data: roleRow } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const role = roleRow?.role === "specialist" ? "specialist" : "client";
  await syncInquiryAppBadge(user.id, role);
  return NextResponse.json({ ok: true });
}
