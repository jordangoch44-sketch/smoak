import { NextResponse } from "next/server";
import { sendPasswordResetLink } from "@/lib/auth/password-reset-email";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let email = "";
  try {
    const body = (await request.json()) as { email?: unknown };
    email = typeof body.email === "string" ? body.email : "";
  } catch {
    return NextResponse.json(
      { ok: false, message: "Enter your email address." },
      { status: 400 }
    );
  }

  const result = await sendPasswordResetLink(email);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
