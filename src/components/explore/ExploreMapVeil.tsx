import { cn } from "@/lib/utils";

/** Black cover over the map. Fades out once the basemap and pins are ready. */
export function ExploreMapVeil({ show }: { show: boolean }) {
  return (
    <div
      className={cn("explore-map-fade", !show && "explore-map-fade--gone")}
      aria-hidden
    />
  );
}
