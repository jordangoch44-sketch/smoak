import { unstable_cache } from "next/cache";
import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  acceptsInquiriesForPublicIds,
  specialistAcceptsInquiries,
} from "@/lib/inquiry/inquiry-destination-server";
import {
  fetchApprovedSpecialistByPublicKey,
  fetchApprovedSpecialistProfiles,
} from "@/lib/profiles/specialist-profiles-db";
import {
  getSupabasePublicConfig,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { findTrainerByPublicKey, hydrateTrainerPublicSlugs } from "@/lib/trainer-profile-path";
import {
  toPublicOverrides,
  toPublicTrainer,
} from "@/lib/profiles/public-trainer-contact";
import { applyPublicMembershipVisibility } from "@/lib/specialist-public-listing";
import type { SpecialistProfileOverrides } from "@/types/specialist-profile-edit";
import type { Trainer } from "@/types/trainer";

export type ApprovedCatalogPayload = {
  profiles: Trainer[];
  overridesById: Record<string, SpecialistProfileOverrides>;
};

const EMPTY_CATALOG_PAYLOAD: ApprovedCatalogPayload = {
  profiles: [],
  overridesById: {},
};

/**
 * Anon client for public catalog reads.
 * Never uses cookies() — safe in generateStaticParams / build and request SSR.
 */
function getCatalogSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const config = getSupabasePublicConfig();
  if (!config) return null;
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function publishApprovedCatalog(
  supabase: SupabaseClient,
  payload: ApprovedCatalogPayload
): Promise<ApprovedCatalogPayload> {
  const accepts = await acceptsInquiriesForPublicIds(
    supabase,
    payload.profiles.map((trainer) => trainer.id)
  );
  const overridesById: Record<string, SpecialistProfileOverrides> = {};
  for (const [id, overrides] of Object.entries(payload.overridesById)) {
    const published = toPublicOverrides(overrides);
    if (Object.keys(published).length > 0) overridesById[id] = published;
  }
  return {
    profiles: payload.profiles.map((trainer) =>
      toPublicTrainer(trainer, accepts.get(trainer.id) === true)
    ),
    overridesById,
  };
}

async function fetchApprovedCatalogUncached(): Promise<ApprovedCatalogPayload> {
  const supabase = getCatalogSupabaseClient();
  if (!supabase) return EMPTY_CATALOG_PAYLOAD;

  const result = await fetchApprovedSpecialistProfiles(supabase);
  if (!result.ok) {
    console.warn(
      "[SMOAC catalog] fetchApprovedSpecialistProfiles failed:",
      result.message
    );
    return EMPTY_CATALOG_PAYLOAD;
  }
  return publishApprovedCatalog(supabase, {
    profiles: result.profiles,
    overridesById: result.overridesById,
  });
}

/**
 * Cross-request cache so soft nav between Home / Explore is not a cold
 * Supabase round-trip every tap. ~45s is enough for marketplace freshness.
 * v15 strips contact emails after the catalog read, outside the client bundle.
 */
const loadApprovedCatalogCached = unstable_cache(
  fetchApprovedCatalogUncached,
  ["approved-specialist-catalog-v15"],
  { revalidate: 45, tags: ["public-catalog"] }
);

/** Approved rows plus overrides. Inline photo bytes are already removed. */
export async function loadApprovedCatalogPayloadForServer(): Promise<ApprovedCatalogPayload> {
  return loadApprovedCatalogCached();
}

/** Skip the 45s catalog cache. Used after a profile save and on pull-to-refresh. */
export async function loadApprovedCatalogPayloadFresh(): Promise<ApprovedCatalogPayload> {
  return fetchApprovedCatalogUncached();
}

/** Approved specialist_profiles for SSR / first paint. Empty when unset or error. */
async function loadApprovedCatalogForServer(): Promise<Trainer[]> {
  const payload = await loadApprovedCatalogCached();
  return payload.profiles;
}

/**
 * Public marketplace list for SSR.
 *
 * - Supabase configured → always `live` (approved rows only; empty list is valid).
 * - Supabase not configured → `seed` demo catalog (local-only, never written to DB here).
 *
 * Wrapped in React `cache()` so Home + nested fetches share one result per request.
 */
export const loadPublicCatalogForServer = cache(
  async (): Promise<{
    trainers: Trainer[];
    mode: "live" | "seed";
  }> => {
    if (!isSupabaseConfigured()) {
      const { trainers } = await import("@/data/trainers");
      return {
        trainers: hydrateTrainerPublicSlugs(
          trainers.map((trainer) =>
            toPublicTrainer(applyPublicMembershipVisibility(trainer), false)
          )
        ),
        mode: "seed",
      };
    }

    const approved = await loadApprovedCatalogForServer();
    return {
      trainers: hydrateTrainerPublicSlugs(
        approved.map(applyPublicMembershipVisibility)
      ),
      mode: "live",
    };
  }
);

/**
 * One approved profile for the phone catalog route.
 * Same row the browser used to read directly, without placement-flag filtering.
 */
export async function loadPublicTrainerRecordForServer(
  id: string
): Promise<Trainer | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getCatalogSupabaseClient();
  if (!supabase) return null;
  const trainer = await fetchApprovedSpecialistByPublicKey(supabase, id);
  if (!trainer) return null;
  const accepts = await specialistAcceptsInquiries(supabase, trainer.id);
  return toPublicTrainer(trainer, accepts);
}

/** Resolve a public profile by id for SSR. Live mode never falls back to seed. */
export async function loadPublicTrainerByIdForServer(
  id: string
): Promise<Trainer | null> {
  if (isSupabaseConfigured()) {
    const supabase = getCatalogSupabaseClient();
    if (supabase) {
      const fresh = await fetchApprovedSpecialistByPublicKey(supabase, id);
      if (fresh) {
        const accepts = await specialistAcceptsInquiries(supabase, fresh.id);
        return applyPublicMembershipVisibility(toPublicTrainer(fresh, accepts));
      }
    }
    const { trainers } = await loadPublicCatalogForServer();
    return findTrainerByPublicKey(trainers, id) ?? null;
  }

  const { trainers: seedTrainers } = await import("@/data/trainers");
  const match = findTrainerByPublicKey(
    hydrateTrainerPublicSlugs(
      seedTrainers.map((trainer) =>
        toPublicTrainer(applyPublicMembershipVisibility(trainer), false)
      )
    ),
    id
  );
  return match ?? null;
}
