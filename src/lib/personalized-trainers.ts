import {
  getTrainerDistanceMiles,
  sortTrainersByProximity,
} from "@/lib/trainer-proximity-sort";
import type { UserGeoPoint } from "@/lib/trainer-proximity-sort";
import type { Trainer } from "@/types";

function normalizeCity(city: string): string {
  return city.trim().toLowerCase();
}

function sortByCityFallback(
  trainers: Trainer[],
  personalizationCity: string | null
): Trainer[] {
  if (!personalizationCity) return trainers;
  const target = normalizeCity(personalizationCity);
  return [...trainers].sort((a, b) => {
    const aLocal = normalizeCity(a.city) === target;
    const bLocal = normalizeCity(b.city) === target;
    if (aLocal && !bLocal) return -1;
    if (!aLocal && bLocal) return 1;
    return 0;
  });
}

/** Closest specialists with a resolvable pin. Distance only — boosts stay in their own rail. */
export function listClosestTrainers(
  trainers: readonly Trainer[],
  user: UserGeoPoint,
  limit = 8
): Trainer[] {
  return trainers
    .map((trainer) => ({
      trainer,
      miles: getTrainerDistanceMiles(trainer, user),
    }))
    .filter(
      (row): row is { trainer: Trainer; miles: number } => row.miles !== null
    )
    .sort((a, b) => {
      if (a.miles !== b.miles) return a.miles - b.miles;
      if (b.trainer.rating !== a.trainer.rating) {
        return b.trainer.rating - a.trainer.rating;
      }
      return b.trainer.reviewCount - a.trainer.reviewCount;
    })
    .slice(0, limit)
    .map((row) => row.trainer);
}

/** Prioritize trainers by distance when coords provided; else marketplace city */
export function sortTrainersByPersonalizationCity(
  trainers: Trainer[],
  personalizationCity: string | null,
  userCoords: UserGeoPoint | null = null
): Trainer[] {
  if (userCoords) {
    return sortTrainersByProximity(trainers, userCoords);
  }
  return sortByCityFallback(trainers, personalizationCity);
}
