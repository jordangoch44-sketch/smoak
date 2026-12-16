"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Stay on a quiet black cover for a fast map. If Apple Maps (or the catalog
 * shell) is still covered after this, bring up the same sweep as business stats.
 */
const MAP_SHIMMER_AFTER_MS = 750;

/** Cover over the map. Fades out once the basemap and pins are ready. */
export function ExploreMapVeil({ show }: { show: boolean }) {
  const [shimmer, setShimmer] = useState(false);

  useEffect(() => {
    if (!show) {
      setShimmer(false);
      return;
    }
    const id = window.setTimeout(() => setShimmer(true), MAP_SHIMMER_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [show]);

  return (
    <div
      className={cn("explore-map-fade", !show && "explore-map-fade--gone")}
      aria-hidden
    >
      {shimmer ? <span className="explore-map-fade__shimmer" /> : null}
    </div>
  );
}
