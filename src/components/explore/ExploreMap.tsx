"use client";

import { useEffect, useState } from "react";
import {
  hasAppleMapsAuthFailed,
  isAppleMapsConfigured,
  loadAppleMapKit,
  subscribeAppleMapsAuthFailed,
} from "@/lib/apple-maps";
import { clearExploreMapWarm } from "./useExploreMapOnline";
import {
  ExploreMapLeaflet,
  type ExploreMapArea,
  type ExploreMapProps,
} from "./ExploreMapLeaflet";
import { ExploreMapApple } from "./ExploreMapApple";

export type { ExploreMapArea, ExploreMapProps };
export {
  clusterTrainersForMap,
  type ExploreMapCluster,
} from "@/lib/explore-map-clusters";

/** Start MapKit while the Search page hydrates, so pins are not waiting on the script. */
if (typeof window !== "undefined" && isAppleMapsConfigured()) {
  void loadAppleMapKit();
}

/**
 * Explore map — Apple Maps (MapKit JS, dark) when
 * `NEXT_PUBLIC_APPLE_MAPS_TOKEN` is set and Apple accepts it.
 * An invalid local token falls back to OpenFreeMap via Leaflet so Search
 * still fades a real map in with the specialists.
 * Shared gyms use one dumbbell pin. Other specialists keep headshot pins.
 * Zoomed in, Apple fitness centers appear as quieter dumbbells with no count.
 */
export function ExploreMap(props: ExploreMapProps) {
  const appleConfigured = isAppleMapsConfigured();
  const [appleFailed, setAppleFailed] = useState(hasAppleMapsAuthFailed);

  useEffect(() => {
    if (!appleConfigured || appleFailed) return;
    return subscribeAppleMapsAuthFailed(() => {
      clearExploreMapWarm();
      setAppleFailed(true);
    });
  }, [appleConfigured, appleFailed]);

  if (!appleConfigured || appleFailed) {
    return <ExploreMapLeaflet {...props} />;
  }
  return <ExploreMapApple {...props} />;
}
