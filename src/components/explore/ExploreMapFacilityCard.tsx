"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useExplicitUserCoordinates } from "@/hooks/useActiveUserCoordinates";
import { formatDistanceMilesAway } from "@/lib/driving-distance";
import type { ExploreMapFacility } from "@/lib/explore-map-facilities";
import { haversineMiles } from "@/lib/geo/haversine";
import { cn } from "@/lib/utils";

const DISMISS_DRAG_PX = 80;

function FacilityMark() {
  return (
    <svg
      className="explore-map-facility-card__icon"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6 8.5v7M18 8.5v7M3.75 10v4M20.25 10v4M6 12h12"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Short card for a gym with no SMOAC specialist. Name, address, and distance. */
export function ExploreMapFacilityCard({
  facility,
  onClose,
}: {
  facility: ExploreMapFacility;
  onClose: () => void;
}) {
  const origin = useExplicitUserCoordinates();
  const [dragOffset, setDragOffset] = useState(0);
  const dragRef = useRef<{ startY: number; pointerId: number } | null>(null);
  const distance =
    origin == null
      ? null
      : formatDistanceMilesAway(
          haversineMiles(
            origin.latitude,
            origin.longitude,
            facility.latitude,
            facility.longitude
          )
        );

  useEffect(() => {
    document.body.classList.add("explore-hub-open");
    return () => {
      document.body.classList.remove("explore-hub-open");
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragRef.current = { startY: event.clientY, pointerId: event.pointerId };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer already gone */
    }
  }, []);

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setDragOffset(Math.max(0, event.clientY - drag.startY));
  }, []);

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const delta = Math.max(0, event.clientY - drag.startY);
      dragRef.current = null;
      setDragOffset(0);
      if (delta >= DISMISS_DRAG_PX) onClose();
    },
    [onClose]
  );

  return (
    <aside
      className={cn(
        "explore-bottom-card-dock",
        "explore-bottom-card-dock--open",
        "explore-bottom-card-dock--solo",
        dragOffset > 0 && "explore-bottom-card-dock--dragging"
      )}
      style={
        dragOffset > 0
          ? { transform: `translate(-50%, ${dragOffset}px)` }
          : undefined
      }
      aria-label={`${facility.name}${facility.address ? `, ${facility.address}` : ""}`}
      onPointerDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div
        className="explore-bottom-card__drag-handle-hit"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-hidden="true"
      >
        <span className="explore-bottom-card__drag-handle" />
      </div>
      <div className="explore-bottom-card explore-bottom-card--facility">
        <div className="explore-bottom-card__photo-col">
          <div className="explore-bottom-card__photo-wrap explore-map-facility-card__mark">
            <FacilityMark />
          </div>
        </div>
        <div className="explore-bottom-card__info-col">
          <h3 className="explore-bottom-card__trainer-name">{facility.name}</h3>
          {facility.address ? (
            <p className="explore-map-facility-card__address">{facility.address}</p>
          ) : null}
          {distance ? (
            <p className="explore-bottom-card__distance">{distance}</p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
