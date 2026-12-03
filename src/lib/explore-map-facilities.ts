import { haversineMiles } from "@/lib/geo/haversine";
import {
  CLUSTER_PROXIMITY_DEGREES,
  EXPLORE_MAP_SINGLE_PIN_SIZE,
  facilityAddressKey,
  type ExploreMapCluster,
} from "@/lib/explore-map-clusters";
import { escapeExploreMapHtml } from "@/lib/explore-map-popup";
import {
  coordinateInMapViewport,
  type ExploreMapViewport,
} from "@/lib/explore-map-visible";

/**
 * Gym pins from Apple appear once the map is this close.
 * 0.08° of latitude is about 5.5 miles north to south.
 * The default 12-mile search is wider, so specialists stay the only pins.
 */
export const EXPLORE_FACILITY_MAX_LATITUDE_DELTA = 0.08;

/** Enough to see a neighborhood without covering the specialist pins. */
export const EXPLORE_FACILITY_PIN_CAP = 18;

export const EXPLORE_FACILITY_PIN_SIZE = EXPLORE_MAP_SINGLE_PIN_SIZE;

export interface ExploreMapFacility {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

export interface AppleFitnessPlaceInput {
  id?: string | null;
  name?: string | null;
  formattedAddress?: string | null;
  latitude: number;
  longitude: number;
}

export function facilitiesVisibleAtLatitudeDelta(latitudeDelta: number): boolean {
  return (
    latitudeDelta > 0 && latitudeDelta <= EXPLORE_FACILITY_MAX_LATITUDE_DELTA
  );
}

/** Radius in meters for a fitness-center search of the current view. */
export function facilitySearchRadiusMeters(latitudeDelta: number): number {
  const heightMiles = Math.max(latitudeDelta, 0) * 69;
  const radiusMiles = heightMiles / 2;
  return Math.round(Math.min(8000, Math.max(500, radiusMiles * 1609.344)));
}

export function formatFacilityAddress(address: string): string {
  return address
    .replace(/,?\s*United States$/i, "")
    .replace(/,?\s*USA$/i, "")
    .trim();
}

export function facilitiesFromApplePlaces(
  places: readonly AppleFitnessPlaceInput[]
): ExploreMapFacility[] {
  const seen = new Set<string>();
  const facilities: ExploreMapFacility[] = [];

  for (const place of places) {
    const name = place.name?.trim() ?? "";
    if (!name) continue;
    if (!Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) {
      continue;
    }
    const appleId = place.id?.trim();
    const id = appleId
      ? `apple:${appleId}`
      : `apple:${place.latitude.toFixed(5)},${place.longitude.toFixed(5)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    facilities.push({
      id,
      name,
      address: formatFacilityAddress(place.formattedAddress?.trim() ?? ""),
      latitude: place.latitude,
      longitude: place.longitude,
    });
  }

  return facilities;
}

function facilityBlocksSpecialist(
  facility: ExploreMapFacility,
  cluster: ExploreMapCluster
): boolean {
  const facilityKey = facilityAddressKey(facility.address);
  if (facilityKey) {
    for (const trainer of cluster.trainers) {
      const trainerKey = facilityAddressKey(trainer.workAddress);
      if (trainerKey && trainerKey === facilityKey) return true;
    }
  }
  return (
    Math.abs(cluster.latitude - facility.latitude) <= CLUSTER_PROXIMITY_DEGREES &&
    Math.abs(cluster.longitude - facility.longitude) <= CLUSTER_PROXIMITY_DEGREES
  );
}

/**
 * Quiet gym pins for the current view.
 * Hidden while zoomed out, dropped when a specialist already occupies the
 * address or the pin, and capped so they stay behind the specialist map.
 */
export function visibleFacilityPins({
  places,
  clusters,
  latitudeDelta,
  viewport,
}: {
  places: readonly ExploreMapFacility[];
  clusters: readonly ExploreMapCluster[];
  latitudeDelta: number;
  viewport: ExploreMapViewport;
}): ExploreMapFacility[] {
  if (!facilitiesVisibleAtLatitudeDelta(latitudeDelta)) return [];

  const visible = places.filter((facility) => {
    if (
      !coordinateInMapViewport(
        facility.latitude,
        facility.longitude,
        viewport
      )
    ) {
      return false;
    }
    return !clusters.some((cluster) =>
      facilityBlocksSpecialist(facility, cluster)
    );
  });

  visible.sort((a, b) => {
    const delta =
      haversineMiles(
        viewport.centerLatitude,
        viewport.centerLongitude,
        a.latitude,
        a.longitude
      ) -
      haversineMiles(
        viewport.centerLatitude,
        viewport.centerLongitude,
        b.latitude,
        b.longitude
      );
    if (Math.abs(delta) > 1e-6) return delta;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  return visible.slice(0, EXPLORE_FACILITY_PIN_CAP);
}

export function sameExploreMapFacilities(
  left: readonly ExploreMapFacility[],
  right: readonly ExploreMapFacility[]
): boolean {
  if (left.length !== right.length) return false;
  return left.every(
    (facility, index) =>
      facility.id === right[index]?.id &&
      facility.latitude === right[index]?.latitude &&
      facility.longitude === right[index]?.longitude
  );
}

const FACILITY_DUMBBELL_SVG = `<svg class="explore-map-pin__gym-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 8.5v7M18 8.5v7M3.75 10v4M20.25 10v4M6 12h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** Same dumbbell as a specialist gym, with no count and no ghost pin. */
export function buildExploreMapFacilityPinHtml(
  facility: ExploreMapFacility,
  isSelected = false
): string {
  const selectedClass = isSelected ? "explore-map-pin--selected" : "";
  return `<div class="explore-map-pin explore-map-pin--single explore-map-pin--facility ${selectedClass}" data-pin-kind="facility" data-cluster-id="${escapeExploreMapHtml(facility.id)}" aria-label="${escapeExploreMapHtml(facility.name)}">
      <div class="explore-map-pin__single-body">
        <div class="explore-map-pin__avatar-ring">
          <span class="explore-map-pin__avatar-img explore-map-pin__gym-mark" aria-hidden="true">${FACILITY_DUMBBELL_SVG}</span>
        </div>
        <span class="explore-map-pin__caret" aria-hidden="true"></span>
      </div>
    </div>`;
}
