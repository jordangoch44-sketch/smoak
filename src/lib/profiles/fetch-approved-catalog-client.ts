import type { SpecialistProfilesFetchResult } from "@/lib/profiles/specialist-profiles-db";
import type { SpecialistProfileOverrides } from "@/types/specialist-profile-edit";
import type { Trainer } from "@/types/trainer";

/**
 * Public catalog over the app origin, not a direct Storage-sized Supabase
 * payload. Profile fields arrive without embedded photo bytes, so a weak
 * radio can finish the list even when pictures stall.
 */
export async function fetchApprovedCatalogFromApp(options?: {
  fresh?: boolean;
}): Promise<SpecialistProfilesFetchResult> {
  const fresh = options?.fresh === true;
  try {
    const response = await fetch(
      fresh ? "/api/catalog/approved?fresh=1" : "/api/catalog/approved",
      {
        headers: { Accept: "application/json" },
        cache: fresh ? "no-store" : "default",
        signal: AbortSignal.timeout(12_000),
      }
    );
    if (!response.ok) {
      return { ok: false, message: "Could not load specialists." };
    }
    const body = (await response.json()) as {
      ok?: boolean;
      profiles?: Trainer[];
      overridesById?: Record<string, SpecialistProfileOverrides>;
    };
    if (!body.ok || !Array.isArray(body.profiles)) {
      return { ok: false, message: "Could not load specialists." };
    }
    return {
      ok: true,
      profiles: body.profiles,
      overridesById: body.overridesById ?? {},
    };
  } catch {
    return { ok: false, message: "Could not load specialists." };
  }
}

export async function fetchApprovedSpecialistFromApp(
  publicKey: string
): Promise<Trainer | null> {
  const key = publicKey.trim();
  if (!key) return null;
  try {
    const response = await fetch(
      `/api/catalog/approved?key=${encodeURIComponent(key)}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(12_000),
      }
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { ok?: boolean; trainer?: Trainer | null };
    if (!body.ok || !body.trainer) return null;
    return body.trainer;
  } catch {
    return null;
  }
}
