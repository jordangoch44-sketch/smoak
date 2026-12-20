import { interpretMarketplaceQuery } from "@/lib/marketplace-search";
import type { TrainerFilters } from "@/types";

interface ParsedSearchFilterUpdates {
  city: string;
  neighborhood: string;
  profession: string;
  specialty: string;
  gender: string;
  priceMin: string;
  priceMax: string;
  serviceType: "" | "virtual";
}

interface ParsedSearchResult {
  /** Full query as typed — shown in search input */
  displayQuery: string;
  /** Remaining terms for text matching after structured tokens are extracted */
  residualQuery: string;
  filterUpdates: ParsedSearchFilterUpdates;
}

const EMPTY_FILTER_UPDATES: ParsedSearchFilterUpdates = {
  city: "",
  neighborhood: "",
  profession: "",
  specialty: "",
  gender: "",
  priceMin: "",
  priceMax: "",
  serviceType: "",
};

/**
 * Parse natural-language search into filter fields + optional residual text.
 * Longest phrases match first; each filter key is set at most once.
 */
function parseSearchQuery(rawQuery: string): ParsedSearchResult {
  const displayQuery = rawQuery.trim();
  const intent = interpretMarketplaceQuery(displayQuery);
  return {
    displayQuery,
    residualQuery: intent.matchNone ? "" : intent.residual,
    filterUpdates: {
      city: intent.city,
      neighborhood: intent.neighborhood,
      profession: intent.profession,
      specialty: intent.specialty,
      gender: intent.gender,
      priceMin: intent.priceMin,
      priceMax: intent.priceMax,
      serviceType: intent.serviceType,
    },
  };
}

/** Apply parsed tokens onto Explore filter state */
function mergeParsedIntoFilters(
  base: TrainerFilters,
  parsed: ParsedSearchFilterUpdates
): TrainerFilters {
  const hasLocationParse = Boolean(parsed.city || parsed.neighborhood);
  return {
    ...base,
    zipCode: hasLocationParse ? "" : base.zipCode,
    city: parsed.city,
    neighborhood: parsed.city ? parsed.neighborhood : "",
    profession: parsed.profession,
    specialty: parsed.specialty,
    gender: parsed.gender,
    priceMin: parsed.priceMin,
    priceMax: parsed.priceMax,
    serviceType: parsed.serviceType || base.serviceType,
  };
}

export function applySearchQueryToExploreState(
  rawQuery: string,
  baseFilters: TrainerFilters
): {
  displayQuery: string;
  residualQuery: string;
  filters: TrainerFilters;
} {
  const parsed = parseSearchQuery(rawQuery);
  return {
    displayQuery: parsed.displayQuery,
    residualQuery: parsed.residualQuery,
    filters: mergeParsedIntoFilters(baseFilters, parsed.filterUpdates),
  };
}
