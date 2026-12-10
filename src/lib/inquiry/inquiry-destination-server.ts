import type { SupabaseClient } from "@supabase/supabase-js";
import {
  emailFromRecord,
  firstPrivateInquiryEmail,
} from "@/lib/inquiry/inquiry-destination";
import {
  resolveSpecialistNotifyEmail,
  resolveSpecialistUserId,
} from "@/lib/specialist-notify-email";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export interface ApprovedListingIdentity {
  id: string;
  name: string;
  userId: string | null;
}

export type ApprovedListingLookup =
  | { ok: true; listing: ApprovedListingIdentity }
  | { ok: false; reason: "missing" | "error" };

function listingName(row: {
  display_name?: unknown;
  profile_data?: unknown;
}): string {
  const display =
    typeof row.display_name === "string" ? row.display_name.trim() : "";
  const data =
    row.profile_data && typeof row.profile_data === "object"
      ? (row.profile_data as { name?: unknown })
      : null;
  const profileName = typeof data?.name === "string" ? data.name.trim() : "";
  return display || profileName || "Specialist";
}

/**
 * Approved public listing for an inquiry. The client’s display name is ignored;
 * the profile id is the only lookup key.
 */
export async function resolveApprovedSpecialistListing(
  supabase: SupabaseClient,
  specialistId: string
): Promise<ApprovedListingLookup> {
  const id = specialistId.trim();
  if (!id) return { ok: false, reason: "missing" };
  const db = createSupabaseServiceClient() ?? supabase;
  const { data, error } = await db
    .from("specialist_profiles")
    .select("id, user_id, display_name, status, profile_data")
    .eq("id", id)
    .eq("status", "approved")
    .maybeSingle();

  if (error) return { ok: false, reason: "error" };
  if (!data || typeof data !== "object") return { ok: false, reason: "missing" };
  const row = data as {
    id?: unknown;
    user_id?: unknown;
    display_name?: unknown;
    profile_data?: unknown;
  };
  const listingId = typeof row.id === "string" ? row.id.trim() : "";
  if (!listingId) return { ok: false, reason: "missing" };
  const userId =
    typeof row.user_id === "string" && row.user_id.trim()
      ? row.user_id.trim()
      : null;
  return {
    ok: true,
    listing: {
      id: listingId,
      name: listingName(row),
      userId,
    },
  };
}

/** True when this approved profile has a private inbox that is not support. */
export async function specialistAcceptsInquiries(
  supabase: SupabaseClient,
  specialistId: string
): Promise<boolean> {
  const listing = await resolveApprovedSpecialistListing(supabase, specialistId);
  if (!listing.ok) return false;
  const userId =
    listing.listing.userId ??
    (await resolveSpecialistUserId(supabase, listing.listing.id));
  const email = await resolveSpecialistNotifyEmail(
    supabase,
    listing.listing.id,
    userId
  );
  return Boolean(email);
}

interface ListingContactRow {
  id: string;
  user_id: string | null;
  application_id: string | null;
  overrides: unknown;
  profile_data: unknown;
}

function chunk<T>(values: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    groups.push(values.slice(index, index + size));
  }
  return groups;
}

/** Public catalog flag. Loads listing rows, then applies the same inbox rules. */
export async function acceptsInquiriesForPublicIds(
  supabase: SupabaseClient,
  ids: readonly string[]
): Promise<Map<string, boolean>> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return new Map();
  const db = createSupabaseServiceClient() ?? supabase;
  const rows: ListingContactRow[] = [];
  for (const group of chunk(unique, 100)) {
    const { data } = await db
      .from("specialist_profiles")
      .select("id, user_id, application_id, overrides, profile_data")
      .in("id", group);
    for (const row of data ?? []) {
      const record = row as {
        id?: unknown;
        user_id?: unknown;
        application_id?: unknown;
        overrides?: unknown;
        profile_data?: unknown;
      };
      const id = typeof record.id === "string" ? record.id : "";
      if (!id) continue;
      rows.push({
        id,
        user_id: typeof record.user_id === "string" ? record.user_id : null,
        application_id:
          typeof record.application_id === "string" ? record.application_id : null,
        overrides: record.overrides,
        profile_data: record.profile_data,
      });
    }
  }
  return acceptsInquiriesByListingId(db, rows);
}

/**
 * Catalog-sized check. Uses the listing row plus account and application
 * emails. Does not call Auth admin per profile.
 */
export async function acceptsInquiriesByListingId(
  supabase: SupabaseClient,
  rows: readonly ListingContactRow[]
): Promise<Map<string, boolean>> {
  const result = new Map<string, boolean>();
  if (rows.length === 0) return result;

  const db = createSupabaseServiceClient() ?? supabase;
  const userIds = [
    ...new Set(
      rows
        .map((row) => row.user_id?.trim() ?? "")
        .filter((id) => id.length > 0)
    ),
  ];
  const applicationIds = [
    ...new Set(
      rows.flatMap((row) =>
        [row.id, row.application_id ?? ""].map((id) => id.trim()).filter(Boolean)
      )
    ),
  ];

  const profileEmailByUser = new Map<string, string>();
  const applicationEmailById = new Map<string, string>();

  for (const ids of chunk(userIds, 100)) {
    const { data } = await db
      .from("profiles")
      .select("user_id, email")
      .in("user_id", ids);
    for (const row of data ?? []) {
      const record = row as { user_id?: unknown; email?: unknown };
      const userId = typeof record.user_id === "string" ? record.user_id : "";
      const email = firstPrivateInquiryEmail([record.email]);
      if (userId && email) profileEmailByUser.set(userId, email);
    }
  }

  for (const ids of chunk(applicationIds, 100)) {
    const { data } = await db
      .from("specialist_applications")
      .select("id, email")
      .in("id", ids);
    for (const row of data ?? []) {
      const record = row as { id?: unknown; email?: unknown };
      const id = typeof record.id === "string" ? record.id : "";
      const email = firstPrivateInquiryEmail([record.email]);
      if (id && email) applicationEmailById.set(id, email);
    }
  }

  for (const row of rows) {
    const userId = row.user_id?.trim() ?? "";
    const applicationId = row.application_id?.trim() ?? "";
    const email = firstPrivateInquiryEmail([
      userId ? profileEmailByUser.get(userId) : null,
      applicationEmailById.get(row.id),
      applicationId ? applicationEmailById.get(applicationId) : null,
      emailFromRecord(row.overrides),
      emailFromRecord(row.profile_data),
    ]);
    result.set(row.id, Boolean(email));
  }
  return result;
}
