import {
  hydrateTrainerPublicSlugs,
  isValidSpecialistSlug,
  type TrainerPublicIdentity,
} from "@/lib/trainer-profile-path";

/**
 * Public profile URLs use the business slug (`/trainers/otg-strength-and-performance`).
 * Older links and the specialist id still resolve (`/trainers/jordan-msz5p0qn`) and
 * redirect. Page views are stored under whichever path the browser actually loaded,
 * so a view count has to include every path that belongs to the same profile.
 */
export function specialistProfileVisitPaths(
  profile: TrainerPublicIdentity & { name?: string | null; city?: string | null }
): string[] {
  const segments = new Set<string>();
  const add = (value: string | null | undefined) => {
    const trimmed = value?.trim() ?? "";
    if (!trimmed || /[/?#]/.test(trimmed)) return;
    segments.add(trimmed);
    segments.add(trimmed.toLowerCase());
  };

  add(profile.id);

  const stored = profile.slug?.trim() ?? "";
  if (stored && isValidSpecialistSlug(stored)) {
    add(stored);
  } else if ((profile.name ?? "").trim()) {
    const [resolved] = hydrateTrainerPublicSlugs([
      {
        id: profile.id,
        slug: stored || null,
        name: profile.name ?? "",
        city: profile.city ?? "",
      },
    ]);
    add(resolved?.slug);
  }

  const paths: string[] = [];
  for (const segment of segments) {
    paths.push(`/trainers/${segment}`);
    const encoded = encodeURIComponent(segment);
    if (encoded !== segment) paths.push(`/trainers/${encoded}`);
  }
  return paths;
}

export function visitPathsFromSpecialistProfile(row: {
  id: string;
  display_name?: string | null;
  city?: string | null;
  profile_data?: unknown;
}): string[] {
  const data =
    row.profile_data && typeof row.profile_data === "object"
      ? (row.profile_data as Record<string, unknown>)
      : {};
  const slug = typeof data.slug === "string" ? data.slug : null;
  const name =
    (typeof data.name === "string" && data.name.trim() ? data.name : null) ??
    row.display_name ??
    "";
  const city =
    (typeof data.city === "string" && data.city.trim() ? data.city : null) ??
    row.city ??
    "";

  return specialistProfileVisitPaths({
    id: row.id,
    slug,
    name,
    city,
  });
}
