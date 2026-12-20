/**
 * Per-specialist activity for the admin specialist list.
 *
 * A view is one recorded open of that specialist's public profile
 * (`/trainers/{slug}` or `/trainers/{id}`). An inquiry is one successful
 * profile-form submit addressed to that specialist. Each event belongs to
 * one specialist, so activity on one profile never increments another row.
 */
import { perHundred } from "@/lib/specialist-analytics-series";
import {
  decodePublicTrainerKey,
  hydrateTrainerPublicSlugs,
  isValidSpecialistSlug,
} from "@/lib/trainer-profile-path";

const DAY_MS = 24 * 60 * 60 * 1000;

export type SpecialistListAnalyticsWindow = "7d" | "30d";

export interface SpecialistListAnalyticsIdentity {
  id: string;
  name: string;
  slug?: string | null;
  city?: string | null;
}

export interface SpecialistListAnalyticsVisit {
  path: string;
  occurredAt: string;
}

export interface SpecialistListAnalyticsInquiry {
  specialistId: string;
  occurredAt: string;
}

export interface SpecialistListAnalyticsRow {
  specialistId: string;
  name: string;
  profileViews: number;
  inquiriesSubmitted: number;
  /** Null when this specialist had no public profile views in the window. */
  inquiriesPer100Views: number | null;
}

export function parseSpecialistListAnalyticsWindow(
  raw: string | null | undefined
): SpecialistListAnalyticsWindow {
  return raw === "30d" ? "30d" : "7d";
}

export function specialistListAnalyticsWindowDays(
  window: SpecialistListAnalyticsWindow
): number {
  return window === "30d" ? 30 : 7;
}

/** Public profile path only — one segment, no nested routes. */
export function profileVisitSegment(path: string): string | null {
  const match = /^\/trainers\/([^/?#]+)\/?$/i.exec(path.trim());
  if (!match?.[1]) return null;
  const decoded = decodePublicTrainerKey(match[1]);
  return decoded || null;
}

function claimPathSegment(
  index: Map<string, string>,
  segment: string,
  specialistId: string,
  overwrite: boolean
): void {
  const trimmed = segment.trim();
  if (!trimmed) return;
  const keys = new Set<string>([trimmed, trimmed.toLowerCase()]);
  const encoded = encodeURIComponent(trimmed);
  keys.add(encoded);
  keys.add(encoded.toLowerCase());
  for (const key of keys) {
    const existing = index.get(key);
    if (existing && existing !== specialistId && !overwrite) continue;
    index.set(key, specialistId);
  }
}

/**
 * Map every public profile path onto exactly one specialist.
 * Stored and catalog slugs are claimed first; the internal id wins if a
 * slug collides with another specialist's id, matching public profile lookup.
 */
export function buildProfileVisitIndex(
  specialists: readonly SpecialistListAnalyticsIdentity[]
): Map<string, string> {
  const hydrated = hydrateTrainerPublicSlugs(
    specialists.map((specialist) => ({
      id: specialist.id,
      slug: specialist.slug ?? null,
      name: specialist.name,
      city: specialist.city ?? "",
    }))
  );
  const index = new Map<string, string>();
  for (const profile of hydrated) {
    const slug = profile.slug?.trim() ?? "";
    if (slug && isValidSpecialistSlug(slug)) {
      claimPathSegment(index, slug, profile.id, false);
    }
  }
  for (const profile of hydrated) {
    claimPathSegment(index, profile.id, profile.id, true);
  }
  return index;
}

export function specialistIdForProfileVisit(
  path: string,
  index: ReadonlyMap<string, string>
): string | null {
  const segment = profileVisitSegment(path);
  if (!segment) return null;
  return (
    index.get(segment) ??
    index.get(segment.toLowerCase()) ??
    index.get(encodeURIComponent(segment)) ??
    null
  );
}

function inWindow(iso: string, sinceMs: number, nowMs: number): boolean {
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return false;
  return at >= sinceMs && at <= nowMs;
}

export function formatInquiriesPer100Views(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(1);
}

export function buildSpecialistListAnalytics(input: {
  specialists: readonly SpecialistListAnalyticsIdentity[];
  visits: readonly SpecialistListAnalyticsVisit[];
  inquiries: readonly SpecialistListAnalyticsInquiry[];
  window: SpecialistListAnalyticsWindow;
  now: Date;
}): SpecialistListAnalyticsRow[] {
  const nowMs = input.now.getTime();
  const sinceMs =
    nowMs - specialistListAnalyticsWindowDays(input.window) * DAY_MS;
  const index = buildProfileVisitIndex(input.specialists);
  const knownIds = new Set(input.specialists.map((specialist) => specialist.id));

  const views = new Map<string, number>();
  const inquiries = new Map<string, number>();
  for (const specialist of input.specialists) {
    views.set(specialist.id, 0);
    inquiries.set(specialist.id, 0);
  }

  for (const visit of input.visits) {
    if (!inWindow(visit.occurredAt, sinceMs, nowMs)) continue;
    const specialistId = specialistIdForProfileVisit(visit.path, index);
    if (!specialistId || !knownIds.has(specialistId)) continue;
    views.set(specialistId, (views.get(specialistId) ?? 0) + 1);
  }

  for (const inquiry of input.inquiries) {
    if (!inWindow(inquiry.occurredAt, sinceMs, nowMs)) continue;
    const specialistId = inquiry.specialistId.trim();
    if (!knownIds.has(specialistId)) continue;
    inquiries.set(specialistId, (inquiries.get(specialistId) ?? 0) + 1);
  }

  return input.specialists.map((specialist) => {
    const profileViews = views.get(specialist.id) ?? 0;
    const inquiriesSubmitted = inquiries.get(specialist.id) ?? 0;
    return {
      specialistId: specialist.id,
      name: specialist.name,
      profileViews,
      inquiriesSubmitted,
      inquiriesPer100Views: perHundred(inquiriesSubmitted, profileViews),
    };
  });
}
