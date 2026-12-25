/**
 * Write first/last-touch campaign tags onto the signed-in user's profile.
 * Never throws. Missing columns or storage must not break sign-up.
 */
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { attributionProfileFields } from "@/lib/analytics/meta";

const ATTRIBUTION_COLUMNS = [
  "first_utm_source",
  "first_utm_medium",
  "first_utm_campaign",
  "first_utm_content",
  "first_utm_term",
  "last_utm_source",
  "last_utm_medium",
  "last_utm_campaign",
  "last_utm_content",
  "last_utm_term",
  "first_fbclid",
  "last_fbclid",
  "first_seen_at",
  "first_referrer",
  "first_landing_page",
] as const;

function isMissingColumnError(message: string): boolean {
  return /42703|column.*does not exist|PGRST204|schema cache/i.test(message);
}

export async function persistSignupAttribution(
  userId: string | null | undefined
): Promise<void> {
  const id = userId?.trim() ?? "";
  if (!id || id.startsWith("dev-")) return;

  try {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    const incoming = attributionProfileFields();

    const { data: existing, error: readError } = await supabase
      .from("profiles")
      .select(ATTRIBUTION_COLUMNS.join(", "))
      .eq("user_id", id)
      .maybeSingle();

    if (readError) {
      if (!isMissingColumnError(readError.message)) {
        console.warn("[meta] attribution read skipped:", readError.message);
      }
      /* TODO: apply supabase/migrations/20261219160000_profile_signup_attribution.sql
         so first/last UTM + fbclid persist on profiles. Sign-up continues either way. */
      return;
    }

    const row = (existing ?? {}) as Record<string, unknown>;
    const patch: Record<string, string | null> = {};

    const firstKeys = [
      "first_utm_source",
      "first_utm_medium",
      "first_utm_campaign",
      "first_utm_content",
      "first_utm_term",
      "first_fbclid",
      "first_seen_at",
      "first_referrer",
      "first_landing_page",
    ] as const;
    for (const key of firstKeys) {
      const already =
        typeof row[key] === "string" ? String(row[key]).trim() : row[key];
      if (already) continue;
      patch[key] = incoming[key] ?? null;
    }

    patch.last_utm_source = incoming.last_utm_source;
    patch.last_utm_medium = incoming.last_utm_medium;
    patch.last_utm_campaign = incoming.last_utm_campaign;
    patch.last_utm_content = incoming.last_utm_content;
    patch.last_utm_term = incoming.last_utm_term;
    patch.last_fbclid = incoming.last_fbclid;

    const { error: writeError } = await supabase
      .from("profiles")
      .update(patch)
      .eq("user_id", id);

    if (writeError) {
      if (!isMissingColumnError(writeError.message)) {
        console.warn("[meta] attribution write skipped:", writeError.message);
      }
    }
  } catch (error) {
    console.warn(
      "[meta] attribution persist skipped:",
      error instanceof Error ? error.message : "unknown"
    );
  }
}
