import type { Trainer, TrainerFilters } from "@/types";
import {
  filterTrainers,
  trainerMatchesSpecialty,
} from "@/lib/trainers";
import {
  getTrainerDistanceMiles,
  sortTrainersByProximity,
  type UserGeoPoint,
} from "@/lib/trainer-proximity-sort";
import { trainerMatchesProfessionCategory } from "@/lib/profession-category";
import {
  interpretMarketplaceQuery,
  isDirectIdentityQuery,
  scoreMarketplaceTrainer,
  trainerMatchesIdentity,
  marketplaceQueryHasTextIntent,
  trainerPassesSearchPreferences,
} from "@/lib/marketplace-search";
import { trainerOffersOnline } from "@/lib/specialist-service-area";

/** Default search radius around ZIP / device GPS (miles). */
export const DEFAULT_EXPLORE_RADIUS_MILES = 7;

/**
 * Fallback metro radius when a marketplace city has no per-city override.
 * Prefer `marketplaceMetroRadiusMiles` for named marketplace cities.
 */
export const DEFAULT_METRO_EXPLORE_RADIUS_MILES = 20;

/** Wider pool for “Suggested specialists” when the area is empty. */
const SUGGESTED_EXPLORE_RADIUS_MILES = 75;

/** Default filter state for Explore page */
export const EMPTY_TRAINER_FILTERS: TrainerFilters = {
  zipCode: "",
  city: "",
  neighborhood: "",
  profession: "",
  specialty: "",
  gender: "",
  priceMin: "",
  priceMax: "",
  serviceType: "",
};

export function countActiveFilters(filters: TrainerFilters): number {
  /* Location is personalization (header ZIP), except typed city / neighborhood. */
  let count = 0;
  if (filters.neighborhood || filters.city) count += 1;
  if (filters.profession) count += 1;
  if (filters.specialty) count += 1;
  if (filters.gender) count += 1;
  if (filters.serviceType) count += 1;
  if (filters.priceMin || filters.priceMax) count += 1;
  return count;
}

/** Combines sidebar filters + search bar query for Explore results */
function filterExploreTrainers(
  trainers: Trainer[],
  filters: TrainerFilters,
  searchQuery: string
): Trainer[] {
  const intent = interpretMarketplaceQuery(searchQuery);
  if (intent.matchNone) return [];
  const queryOwnsCategory = Boolean(
    searchQuery.trim() &&
      (intent.profession ||
        intent.specialty ||
        intent.credential ||
        intent.ambiguousPt)
  );
  const structural: TrainerFilters = queryOwnsCategory
    ? { ...filters, profession: "", specialty: "" }
    : filters;
  let pool = filterTrainers(trainers, structural);
  /* A price chip like "$50 – $100" is not a text search. Scoring it would
   * drop every specialist, including the ones inside the slider. */
  if (!searchQuery.trim() || !marketplaceQueryHasTextIntent(intent)) return pool;
  pool = pool.filter((trainer) => scoreMarketplaceTrainer(trainer, intent) > 0);
  pool = pool.filter((trainer) => trainerPassesSearchPreferences(trainer, intent));
  if (filters.serviceType === "virtual") {
    pool = pool.filter((trainer) => trainerOffersOnline(trainer));
  }
  return pool;
}

/** Keep gender / price / service mode; drop location text filters for suggestions. */
function suggestionBaseFilters(filters: TrainerFilters): TrainerFilters {
  return {
    ...EMPTY_TRAINER_FILTERS,
    gender: filters.gender,
    priceMin: filters.priceMin,
    priceMax: filters.priceMax,
    serviceType: filters.serviceType,
  };
}

function categoryAffinityScore(
  trainer: Trainer,
  filters: TrainerFilters
): number {
  let score = 0;
  if (
    filters.profession &&
    trainerMatchesProfessionCategory(trainer, filters.profession)
  ) {
    score += 3;
  }
  if (filters.specialty && trainerMatchesSpecialty(trainer, filters.specialty)) {
    score += 2;
  }
  return score;
}

function normalizePlaceKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

/** Typed “in Mission Valley” should match neighborhood / service area, not only a radius. */
function trainerMatchesTypedPlace(
  trainer: Trainer,
  filters: TrainerFilters
): boolean {
  const neighborhood = normalizePlaceKey(filters.neighborhood);
  if (neighborhood) {
    const areas = [
      trainer.neighborhood,
      trainer.location,
      ...(trainer.serviceArea ?? []),
    ]
      .map((value) => normalizePlaceKey(value ?? ""))
      .filter(Boolean);
    return areas.some(
      (area) => area === neighborhood || area.includes(neighborhood)
    );
  }

  const city = normalizePlaceKey(filters.city);
  if (!city) return false;
  return normalizePlaceKey(trainer.city ?? "") === city;
}

function uniqueTrainers(groups: Trainer[][]): Trainer[] {
  const byId = new Map<string, Trainer>();
  for (const group of groups) {
    for (const trainer of group) {
      byId.set(trainer.id, trainer);
    }
  }
  return [...byId.values()];
}

function filterTrainersWithinRadius(
  trainers: Trainer[],
  origin: UserGeoPoint | null,
  radiusMiles: number | null
): Trainer[] {
  if (!origin || radiusMiles == null) return trainers;
  return trainers.filter((trainer) => {
    const miles = getTrainerDistanceMiles(trainer, origin);
    return miles != null && miles <= radiusMiles;
  });
}

export interface ExploreAreaResult {
  trainers: Trainer[];
  /** True when primary list used an expanded (no hard radius) search */
  nearbyExpanded: boolean;
  /** True when an origin+radius search returned zero in-area matches */
  areaEmpty: boolean;
}

/**
 * Primary Explore matches: category/text filters + optional hard ZIP radius.
 * Does not auto-strip filters — empty area stays empty until the user broadens.
 */
export function filterExploreTrainersInArea(
  trainers: Trainer[],
  filters: TrainerFilters,
  searchQuery: string,
  origin: UserGeoPoint | null,
  options: {
    radiusMiles: number | null;
    nearbyExpanded?: boolean;
  }
): ExploreAreaResult {
  const intent = interpretMarketplaceQuery(searchQuery);
  const base = filterExploreTrainers(trainers, filters, searchQuery);
  const radiusMiles = options.nearbyExpanded ? null : options.radiusMiles;
  const inRadius = filterTrainersWithinRadius(base, origin, radiusMiles);
  const typedPlace = Boolean(
    filters.neighborhood.trim() || filters.city.trim()
  );
  const named = typedPlace
    ? base.filter((trainer) => trainerMatchesTypedPlace(trainer, filters))
    : [];
  /* A typed person or business name stays in the list outside the radius. */
  const identityMatches =
    isDirectIdentityQuery(intent)
      ? base.filter((trainer) => trainerMatchesIdentity(trainer, intent))
      : [];
  /* Online coaching can serve the selected area without a local pin. */
  const onlineMatches =
    !typedPlace &&
    (filters.serviceType === "virtual" || intent.serviceType === "virtual")
      ? base.filter((trainer) => trainerOffersOnline(trainer))
      : [];
  const inArea = typedPlace
    ? uniqueTrainers([named, inRadius, identityMatches])
    : uniqueTrainers([inRadius, identityMatches, onlineMatches]);
  const areaEmpty = Boolean(
    origin &&
      options.radiusMiles != null &&
      !options.nearbyExpanded &&
      inArea.length === 0 &&
      base.length > 0
  );

  return {
    trainers: inArea,
    nearbyExpanded: Boolean(options.nearbyExpanded),
    areaEmpty,
  };
}

/**
 * Nearby suggestions when the area is empty — proximity + category affinity.
 * Read-only ranking over the public catalog (no profile writes).
 */
export function getSuggestedExploreTrainers(
  trainers: Trainer[],
  filters: TrainerFilters,
  origin: UserGeoPoint | null,
  options: {
    excludeIds?: Iterable<string>;
    radiusMiles?: number;
    limit?: number;
  } = {}
): Trainer[] {
  const exclude = new Set(options.excludeIds ?? []);
  const radiusMiles = options.radiusMiles ?? SUGGESTED_EXPLORE_RADIUS_MILES;
  const limit = options.limit ?? 12;

  const soft = filterTrainers(trainers, suggestionBaseFilters(filters)).filter(
    (trainer) => !exclude.has(trainer.id)
  );

  const withDistance = soft
    .map((trainer) => {
      const miles = origin ? getTrainerDistanceMiles(trainer, origin) : null;
      return {
        trainer,
        miles,
        affinity: categoryAffinityScore(trainer, filters),
      };
    })
    .filter((row) => {
      if (!origin) return true;
      if (row.miles == null) return false;
      return row.miles <= radiusMiles;
    })
    .sort((a, b) => {
      if (a.affinity !== b.affinity) return b.affinity - a.affinity;
      if (a.miles == null && b.miles == null) return 0;
      if (a.miles == null) return 1;
      if (b.miles == null) return -1;
      if (a.miles !== b.miles) return a.miles - b.miles;
      return b.trainer.rating - a.trainer.rating;
    });

  if (withDistance.length > 0) {
    return withDistance.slice(0, limit).map((row) => row.trainer);
  }

  /* No geo origin — still suggest closest category affinity from soft pool */
  return sortTrainersByProximity(soft, origin, {
    profession: filters.profession,
    specialty: filters.specialty,
  }).slice(0, limit);
}
