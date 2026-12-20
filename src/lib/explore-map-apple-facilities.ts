import type { AppleMapKit } from "@/lib/apple-maps";
import {
  facilitiesFromApplePlaces,
  facilitySearchRadiusMeters,
  type ExploreMapFacility,
} from "@/lib/explore-map-facilities";

/**
 * Fitness centers around a map center. Failures return no pins so Search
 * still shows specialists.
 */
export async function searchAppleFitnessCenters(
  mapkit: AppleMapKit,
  center: { latitude: number; longitude: number },
  latitudeDelta: number
): Promise<ExploreMapFacility[]> {
  const radius = Math.min(
    facilitySearchRadiusMeters(latitudeDelta),
    mapkit.PointsOfInterestSearch.MaxRadius
  );
  const search = new mapkit.PointsOfInterestSearch({
    center: new mapkit.Coordinate(center.latitude, center.longitude),
    radius,
    pointOfInterestFilter: mapkit.PointOfInterestFilter.including([
      mapkit.PointOfInterestCategory.FitnessCenter,
    ]),
  });

  try {
    const result = await search.search();
    const places = result.places.flatMap((place) => {
      if (
        place.pointOfInterestCategory &&
        place.pointOfInterestCategory !==
          mapkit.PointOfInterestCategory.FitnessCenter
      ) {
        return [];
      }
      const coordinate = place.coordinate;
      if (!coordinate) return [];
      return [
        {
          id: place.id,
          name: place.name,
          formattedAddress: place.formattedAddress,
          latitude: coordinate.latitude,
          longitude: coordinate.longitude,
        },
      ];
    });
    return facilitiesFromApplePlaces(places);
  } catch {
    return [];
  }
}
