import { NextResponse } from "next/server";
import {
  loadApprovedCatalogPayloadForServer,
  loadPublicTrainerRecordForServer,
} from "@/lib/profiles/fetch-approved-catalog-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CACHE_CONTROL = "public, max-age=30, stale-while-revalidate=120";

/**
 * Lean public catalog for phones. The server talks to Supabase; the device
 * receives profile fields, not embedded photo bytes.
 */
export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key")?.trim() ?? "";

  if (key) {
    const trainer = await loadPublicTrainerRecordForServer(key);
    return NextResponse.json(
      { ok: true, trainer },
      { headers: { "Cache-Control": CACHE_CONTROL } }
    );
  }

  const payload = await loadApprovedCatalogPayloadForServer();
  return NextResponse.json(
    {
      ok: true,
      profiles: payload.profiles,
      overridesById: payload.overridesById,
    },
    { headers: { "Cache-Control": CACHE_CONTROL } }
  );
}
