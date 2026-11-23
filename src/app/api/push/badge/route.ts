import { NextResponse } from "next/server";
import { syncSpecialistInquiryAppBadge } from "@/lib/push/inquiry-push";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Refresh the specialist's home-screen badge from unread inquiries. */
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

  if (roleRow?.role !== "specialist") {
    return NextResponse.json({ ok: true, skipped: true });
  }

  await syncSpecialistInquiryAppBadge(user.id);
  return NextResponse.json({ ok: true });
}
