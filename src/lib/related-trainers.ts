import type { Trainer } from "@/types";
import { listPublicMarketplaceTrainers } from "@/lib/marketplace-public-catalog";
import { haversineMiles } from "@/lib/geo/haversine";
import {
  getTrainerDistanceMiles,
  type UserGeoPoint,
} from "@/lib/trainer-proximity-sort";
import { isTrainerSponsored } from "@/lib/trainer-sponsorship";

/** Same city, or this many miles from the open profile, counts as the area. */
const NEARBY_RADIUS_MILES = 45;

function normalizeCity(city: string): string {
  return city.trim().toLowerCase();
}

function excludeSelf(trainers: Trainer[], trainerId: string): Trainer[] {
  return trainers.filter((t) => t.id !== trainerId);
}

function milesBetween(from: Trainer, to: Trainer): number {
  if (
    !Number.isFinite(from.latitude) ||
    !Number.isFinite(from.longitude) ||
    !Number.isFinite(to.latitude) ||
    !Number.isFinite(to.longitude)
  ) {
    return Number.POSITIVE_INFINITY;
  }
  return haversineMiles(from.latitude, from.longitude, to.latitude, to.longitude);
}

function specialtyOverlap(source: Trainer, candidate: Trainer): number {
  const wanted = new Set(
    source.specialty
      .map((label) => label.trim().toLowerCase())
      .filter(Boolean)
  );
  if (wanted.size === 0) return 0;

  const seen = new Set<string>();
  let count = 0;
  for (const raw of candidate.specialty) {
    const key = raw.trim().toLowerCase();
    if (!key || seen.has(key) || !wanted.has(key)) continue;
    seen.add(key);
    count += 1;
  }
  return count;
}

function inTrainerArea(
  trainer: Trainer,
  candidate: Trainer,
  miles: number
): boolean {
  return (
    normalizeCity(candidate.city) === normalizeCity(trainer.city) ||
    miles <= NEARBY_RADIUS_MILES
  );
}

/**
 * Nearby Boosted Profile placements for the profile “Picks for you” rail.
 * Paid `sponsored` only — no organic fillers. Hidden when nobody is boosting.
 */
export function getSponsoredPicksNearTrainer(
  trainer: Trainer,
  limit = 8
): Trainer[] {
  const catalog = excludeSelf(listPublicMarketplaceTrainers(), trainer.id);

  return catalog
    .filter((candidate) => isTrainerSponsored(candidate))
    .map((candidate) => ({
      candidate,
      miles: milesBetween(trainer, candidate),
    }))
    .filter((row) => inTrainerArea(trainer, row.candidate, row.miles))
    .sort((a, b) => a.miles - b.miles)
    .map((row) => row.candidate)
    .slice(0, limit);
}

function closestMiles(
  trainer: Trainer,
  candidate: Trainer,
  viewer: UserGeoPoint | null
): number {
  if (viewer) {
    return getTrainerDistanceMiles(candidate, viewer) ?? Number.POSITIVE_INFINITY;
  }
  return milesBetween(trainer, candidate);
}

/**
 * Organic “You may also like” rail.
 * Specialists in the open profile’s area.
 * Closest first — from the visitor when they have a location, otherwise
 * from the open profile. Shared specialties break a distance tie.
 */
export function rankAlsoLikeTrainers(
  trainer: Trainer,
  catalog: readonly Trainer[],
  limit = 8,
  excludeIds: readonly string[] = [],
  viewer: UserGeoPoint | null = null
): Trainer[] {
  const excluded = new Set([trainer.id, ...excludeIds]);

  return catalog
    .filter((candidate) => !excluded.has(candidate.id))
    .map((candidate) => ({
      candidate,
      fromTrainer: milesBetween(trainer, candidate),
      miles: closestMiles(trainer, candidate, viewer),
      overlap: specialtyOverlap(trainer, candidate),
    }))
    .filter((row) => inTrainerArea(trainer, row.candidate, row.fromTrainer))
    .sort((a, b) => {
      const aKnown = Number.isFinite(a.miles);
      const bKnown = Number.isFinite(b.miles);
      if (aKnown && bKnown && a.miles !== b.miles) return a.miles - b.miles;
      if (aKnown !== bKnown) return aKnown ? -1 : 1;
      return b.overlap - a.overlap;
    })
    .slice(0, limit)
    .map((row) => row.candidate);
}

export function getAlsoLikeNearTrainer(
  trainer: Trainer,
  limit = 8,
  excludeIds: readonly string[] = [],
  viewer: UserGeoPoint | null = null
): Trainer[] {
  return rankAlsoLikeTrainers(
    trainer,
    listPublicMarketplaceTrainers(),
    limit,
    excludeIds,
    viewer
  );
}

/** First sentence for hero — keeps the first-viewport scan light */
export function firstSentence(text: string, maxLength = 110): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^(.+?[.!?])(\s|$)/);
  const sentence = match?.[1]?.trim() || trimmed;
  if (sentence.length <= maxLength) return sentence;
  return `${sentence.slice(0, maxLength - 1).trimEnd()}…`;
}
