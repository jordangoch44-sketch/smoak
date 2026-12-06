import { NextResponse } from "next/server";
import {
  loadApprovedCatalogPayloadForServer,
  loadApprovedCatalogPayloadFresh,
  loadPublicTrainerRecordForServer,
} from "@/lib/profiles/fetch-approved-catalog-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CACHE_CONTROL = "private, max-age=0, must-revalidate";
const FRESH_CACHE_CONTROL = "private, no-store";

/**
 * Lean public catalog for phones. The server talks to Supabase; the device
 * receives profile fields, not embedded photo bytes.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key")?.trim() ?? "";
  const fresh = url.searchParams.get("fresh") === "1";
  const cacheControl = fresh ? FRESH_CACHE_CONTROL : CACHE_CONTROL;

  if (key) {
    const trainer = await loadPublicTrainerRecordForServer(key);
    return NextResponse.json(
      { ok: true, trainer },
      { headers: { "Cache-Control": cacheControl } }
    );
  }

  const payload = fresh
    ? await loadApprovedCatalogPayloadFresh()
    : await loadApprovedCatalogPayloadForServer();
  return NextResponse.json(
    {
      ok: true,
      profiles: payload.profiles,
      overridesById: payload.overridesById,
    },
    { headers: { "Cache-Control": cacheControl } }
  );
}
