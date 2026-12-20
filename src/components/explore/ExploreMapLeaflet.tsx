"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import "leaflet/dist/leaflet.css";
import type { Trainer } from "@/types";
import { FoldedMapIcon } from "@/components/ui/icons";
import {
  useProfileSheetOpen,
  useSiteLocationGateOpen,
} from "@/hooks/useProfileSheetOpen";
import { useExploreMapLayoutEpoch } from "@/hooks/useExploreMapLayoutEpoch";
import { useExploreMapSwipeRoster } from "@/hooks/useExploreMapSwipeRoster";
import {
  exploreMapCarouselSlides,
  findExploreMapSlide,
} from "@/lib/explore-map-visible";
import { DEFAULT_EXPLORE_RADIUS_MILES } from "@/lib/explore";
import { defaultMarketplaceCenter } from "@/lib/marketplace-city-centers";
import {
  exploreSearchAreasDiffer,
  searchAreaFromMapViewport,
  type ExploreSearchArea,
} from "@/lib/explore-map-area";
import {
  warmExploreMapCluster,
} from "@/lib/warm-trainer-profile-navigation";
import { bindExploreMapPopupProfileNav } from "@/lib/explore-map-profile-nav";
import { syncExploreMapPinSelection } from "@/lib/explore-map-pin-frame";
import { getExploreMapBasemap } from "@/lib/explore-map-tiles";
import {
  clusterTrainersForMap,
  clustersPinSignature,
  exploreMapPinKey,
  gymClusterAddressLabel,
  bindExploreMapPinSelect,
  buildExploreMapPinHtml,
  exploreMapPinPresentation,
  type ExploreMapCluster,
} from "@/lib/explore-map-clusters";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { ExploreMapBottomCard } from "./ExploreMapBottomCard";
import { ExploreMapSearchRing } from "./ExploreMapSearchRing";
import { ExploreMapVeil } from "./ExploreMapVeil";
import {
  useExploreMapOnline,
  whenMapPinsPainted,
} from "./useExploreMapOnline";
import { cn } from "@/lib/utils";

export type ExploreMapArea = {
  latitude: number;
  longitude: number;
};

export interface ExploreMapProps {
  trainers: Trainer[];
  /** Search / personalization area — frames the map even when pins are sparse */
  areaCenter?: ExploreMapArea | null;
  /**
   * Precise device GPS only. Never ZIP/city centroids, never Search-here center.
   * Null → no “you are here” ME dot.
   */
  userLocationDot?: ExploreMapArea | null;
  /** Active area used for pins + list (default 12 mi around origin) */
  activeSearchArea?: ExploreSearchArea | null;
  /** User started panning/zooming — show searching state */
  onMapSearchStart?: () => void;
  /** Map area search is in flight — center smoke ring until pins settle */
  searchLoading?: boolean;
  /** User finished moving the map — pending viewport for auto-search */
  onPendingSearchAreaChange?: (area: ExploreSearchArea | null) => void;
  /** Recenter camera + reset results to default 12-mile frame */
  onRecenterSearch?: () => void;
  /**
   * New value on each search. Picks which specialist is the front pin
   * when several share a location. Stays put until the next search.
   */
  pinFaceSeed?: number;
  /**
   * Catalog is still empty. Keep the map veiled so an empty frame does not
   * flash before specialist pins exist.
   */
  specialistsPending?: boolean;
  /** Display-only: no drag / zoom (default true) */
  locked?: boolean;
  /** `split` = compact height; `panel` = full map view; `hero` = full-bleed under header; `column` = desktop split rail */
  variant?: "panel" | "split" | "hero" | "column";
  showNotes?: boolean;
  /**
   * When set, the camera frames the current result pins instead of the
   * user’s area. Place searches leave this empty so the map stays on that area.
   * The value is the search text — panning does not change it, so the camera
   * does not jump back after a map move.
   */
  resultFrameKey?: string;
}

const FALLBACK_CENTER: ExploreMapArea = defaultMarketplaceCenter();

const METERS_PER_MILE = 1609.344;

function frameRadiusMiles(
  map: import("leaflet").Map,
  L: typeof import("leaflet"),
  center: ExploreMapArea,
  radiusMiles: number
) {
  try {
    const circle = L.circle([center.latitude, center.longitude], {
      radius: radiusMiles * METERS_PER_MILE,
      interactive: false,
    });
    map.fitBounds(circle.getBounds(), {
      animate: false,
      padding: [28, 28],
    });
    circle.remove();
  } catch {
    map.setView([center.latitude, center.longitude], 11, { animate: false });
  }
}

function clustersFrameKey(clusters: ExploreMapCluster[]): string {
  if (clusters.length === 0) return "clusters:empty";
  const first = clusters[0];
  const last = clusters[clusters.length - 1];
  return `clusters:${clusters.length}:${first.latitude.toFixed(3)},${first.longitude.toFixed(3)}:${last.latitude.toFixed(3)},${last.longitude.toFixed(3)}`;
}

function safeInvalidateMapSize(
  map: import("leaflet").Map | null | undefined,
  lastSizeKey?: { current: string }
): boolean {
  if (!map) return false;
  const container = map.getContainer?.();
  if (!container?.isConnected) return false;
  const { width, height } = container.getBoundingClientRect();
  if (width <= 0 || height <= 0) return false;
  const key = `${Math.round(width)}x${Math.round(height)}`;
  if (lastSizeKey) {
    if (key === lastSizeKey.current) return false;
    lastSizeKey.current = key;
  }
  try {
    map.invalidateSize({ animate: false });
    return true;
  } catch {
    if (lastSizeKey) lastSizeKey.current = "";
    return false;
  }
}

function fitMappedClusters(
  map: import("leaflet").Map,
  L: typeof import("leaflet"),
  clusters: ExploreMapCluster[]
) {
  if (clusters.length === 0) return;
  if (clusters.length === 1) {
    map.setView([clusters[0].latitude, clusters[0].longitude], 12, { animate: false });
    return;
  }
  try {
    const bounds = L.latLngBounds(
      clusters.map((c) => [c.latitude, c.longitude] as [number, number])
    );
    map.fitBounds(bounds, {
      animate: false,
      padding: [36, 36],
      maxZoom: 13,
    });
  } catch {
    map.setView([clusters[0].latitude, clusters[0].longitude], 11, { animate: false });
  }
}

/**
 * Leaflet + OpenFreeMap / CARTO fallback when Apple Maps token is unset.
 */
export function ExploreMapLeaflet({
  trainers,
  areaCenter = null,
  userLocationDot = null,
  activeSearchArea = null,
  onPendingSearchAreaChange,
  onMapSearchStart,
  searchLoading = false,
  onRecenterSearch,
  pinFaceSeed = 0,
  specialistsPending = false,
  locked = true,
  variant = "panel",
  showNotes = true,
  resultFrameKey = "",
}: ExploreMapProps) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markersLayerRef = useRef<import("leaflet").LayerGroup | null>(null);
  const areaDotRef = useRef<import("leaflet").Marker | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const framedOriginRef = useRef<string>("");
  const areaCenterRef = useRef(areaCenter);
  areaCenterRef.current = areaCenter;
  const activeSearchAreaRef = useRef(activeSearchArea);
  activeSearchAreaRef.current = activeSearchArea;
  const resultFrameKeyRef = useRef(resultFrameKey);
  resultFrameKeyRef.current = resultFrameKey;
  const onPendingRef = useRef(onPendingSearchAreaChange);
  onPendingRef.current = onPendingSearchAreaChange;
  const onMapSearchStartRef = useRef(onMapSearchStart);
  onMapSearchStartRef.current = onMapSearchStart;
  /** Ignore moveend until this timestamp (programmatic camera moves) */
  const suppressUntilRef = useRef(0);
  const [mapEpoch, setMapEpoch] = useState(0);
  const [selectedTrainerId, setSelectedTrainerId] = useState<string | null>(null);
  const [pinnedGymId, setPinnedGymId] = useState<string | null>(null);
  const selectedTrainerIdRef = useRef<string | null>(null);
  selectedTrainerIdRef.current = selectedTrainerId;
  const selectedClusterIdRef = useRef<string | null>(null);
  const userMapGestureRef = useRef(false);
  const rosterSettleTimerRef = useRef(0);
  const rosterSettleUserRef = useRef(false);
  const pinsSignatureRef = useRef("");
  const pinMarkersRef = useRef<
    Array<{ key: string; marker: import("leaflet").Marker }>
  >([]);
  const meMarkerKeyRef = useRef("");
  const profileSheetOpen = useProfileSheetOpen();
  const locationGateOpen = useSiteLocationGateOpen();
  const mapPaused = profileSheetOpen || locationGateOpen;
  const layoutEpoch = useExploreMapLayoutEpoch();
  const wasPausedRef = useRef(false);
  const mapSizeKeyRef = useRef("");
  const canvasHeightRef = useRef(0);

  const clearSelection = useCallback(() => {
    selectedClusterIdRef.current = null;
    setSelectedTrainerId(null);
    setPinnedGymId(null);
    syncExploreMapPinSelection(containerRef.current, null);
  }, []);

  const selectCluster = useCallback(
    (cluster: ExploreMapCluster, trainerId?: string) => {
      const nextTrainerId = trainerId ?? cluster.primaryTrainer.id;
      const clusterChanged = selectedClusterIdRef.current !== cluster.id;
      if (selectedTrainerIdRef.current !== nextTrainerId) {
        selectedTrainerIdRef.current = nextTrainerId;
        setSelectedTrainerId(nextTrainerId);
      }
      selectedClusterIdRef.current = cluster.id;
      if (trainerId == null) {
        setPinnedGymId(cluster.kind === "gym" ? cluster.id : null);
      }
      if (clusterChanged) {
        warmExploreMapCluster(cluster, routerRef.current);
      }
      mapRef.current?.closePopup();
      syncExploreMapPinSelection(containerRef.current, cluster.id);
    },
    []
  );

  const clusters = useMemo(() => {
    return clusterTrainersForMap(trainers, pinFaceSeed);
  }, [trainers, pinFaceSeed]);
  const clustersRef = useRef(clusters);
  clustersRef.current = clusters;
  const pinSignature = useMemo(() => {
    const meKey = userLocationDot
      ? `me:${userLocationDot.latitude.toFixed(4)},${userLocationDot.longitude.toFixed(4)}`
      : "me:none";
    return `${clustersPinSignature(clusters)}|${meKey}`;
  }, [clusters, userLocationDot]);
  const pinSignatureRef = useRef(pinSignature);
  pinSignatureRef.current = pinSignature;
  const frameToken = areaCenter
    ? `${areaCenter.latitude.toFixed(4)},${areaCenter.longitude.toFixed(4)}`
    : "open";
  const {
    showVeil,
    revealed,
    noteBasemapSettled,
    markPinsPlaced,
    reset,
  } = useExploreMapOnline({
    pinSignature,
    frameToken,
    hold: specialistsPending,
  });
  const revealedRef = useRef(revealed);
  revealedRef.current = revealed;
  const noteBasemapSettledRef = useRef(noteBasemapSettled);
  noteBasemapSettledRef.current = noteBasemapSettled;
  const resetRef = useRef(reset);
  resetRef.current = reset;
  const markPinsPlacedRef = useRef(markPinsPlaced);
  markPinsPlacedRef.current = markPinsPlaced;

  const readViewport = useCallback(() => {
    const map = mapRef.current;
    if (!map) return null;
    const bounds = map.getBounds();
    const center = map.getCenter();
    return {
      north: bounds.getNorth(),
      south: bounds.getSouth(),
      east: bounds.getEast(),
      west: bounds.getWest(),
      centerLatitude: center.lat,
      centerLongitude: center.lng,
    };
  }, []);

  const { slides: visibleSlides, noteUserMoveEnd, noteProgrammaticMoveEnd } =
    useExploreMapSwipeRoster({
      clusters,
      readViewport,
      suppressUntilRef,
    });
  const noteUserMoveEndRef = useRef(noteUserMoveEnd);
  noteUserMoveEndRef.current = noteUserMoveEnd;
  const noteProgrammaticMoveEndRef = useRef(noteProgrammaticMoveEnd);
  noteProgrammaticMoveEndRef.current = noteProgrammaticMoveEnd;
  const selectedSlide = useMemo(
    () => findExploreMapSlide(clusters, selectedTrainerId),
    [clusters, selectedTrainerId]
  );
  const pinnedGym = useMemo(
    () =>
      pinnedGymId
        ? (clusters.find(
            (cluster) => cluster.id === pinnedGymId && cluster.kind === "gym"
          ) ?? null)
        : null,
    [clusters, pinnedGymId]
  );
  const cardSlides = useMemo(() => {
    if (pinnedGymId && !pinnedGym) return [];
    return exploreMapCarouselSlides(pinnedGym, visibleSlides);
  }, [pinnedGym, pinnedGymId, visibleSlides]);

  useEffect(() => {
    const trainerId = selectedTrainerIdRef.current;
    if (!trainerId && !selectedClusterIdRef.current) return;
    const home = trainerId
      ? clusters.find((cluster) =>
          cluster.trainers.some((trainer) => trainer.id === trainerId)
        )
      : clusters.find((cluster) => cluster.id === selectedClusterIdRef.current);
    if (!home) {
      clearSelection();
      return;
    }
    if (selectedClusterIdRef.current !== home.id) {
      selectedClusterIdRef.current = home.id;
      syncExploreMapPinSelection(containerRef.current, home.id);
    }
  }, [clusters, clearSelection]);

  const trainersRef = useRef(trainers);
  trainersRef.current = trainers;

  /*
   * Map popups use raw HTML anchors. Intercept pointer-up / click so we
   * soft-navigate like list cards instead of a full document load.
   */
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    function onPinPress(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const pinEl = target.closest<HTMLElement>(".explore-map-pin");
      if (!pinEl) return;
      const clusterId = pinEl.getAttribute("data-cluster-id");
      if (!clusterId) return;
      const cluster = clustersRef.current.find((c) => c.id === clusterId);
      if (cluster) warmExploreMapCluster(cluster, routerRef.current);
    }

    const unbindPopupNav = bindExploreMapPopupProfileNav(
      root,
      () => trainersRef.current,
      router,
      () => {
        mapRef.current?.closePopup();
      }
    );
    root.addEventListener("pointerdown", onPinPress, true);
    return () => {
      unbindPopupNav();
      root.removeEventListener("pointerdown", onPinPress, true);
    };
  }, [router]);

  const areaKey = areaCenter
    ? `${areaCenter.latitude.toFixed(4)},${areaCenter.longitude.toFixed(4)}`
    : "";

  const suppressMoves = useCallback((ms = 220) => {
    suppressUntilRef.current = Date.now() + ms;
  }, []);

  const emitPendingFromMap = useCallback((map: import("leaflet").Map) => {
    if (Date.now() < suppressUntilRef.current) return;
    const center = map.getCenter();
    const ne = map.getBounds().getNorthEast();
    const viewport = searchAreaFromMapViewport(
      center.lat,
      center.lng,
      ne.lat,
      ne.lng
    );
    const active = activeSearchAreaRef.current;
    const notify = onPendingRef.current;
    if (!notify) return;
    if (active && !exploreSearchAreasDiffer(viewport, active)) {
      notify(null);
      return;
    }
    notify(viewport);
  }, []);

  const applyLiveCamera = useCallback(
    (map: import("leaflet").Map, L: typeof import("leaflet")) => {
      suppressUntilRef.current = Date.now() + 1000;
      const origin = areaCenterRef.current;
      const currentClusters = clustersRef.current;
      if (resultFrameKeyRef.current && currentClusters.length > 0) {
        fitMappedClusters(map, L, currentClusters);
        framedOriginRef.current = `results:${resultFrameKeyRef.current}`;
      } else if (resultFrameKeyRef.current) {
        if (origin) {
          const radius =
            activeSearchAreaRef.current?.radiusMiles ??
            DEFAULT_EXPLORE_RADIUS_MILES;
          frameRadiusMiles(map, L, origin, radius);
        }
        framedOriginRef.current = `results-wait:${resultFrameKeyRef.current}`;
      } else if (origin) {
        const radius =
          activeSearchAreaRef.current?.radiusMiles ??
          DEFAULT_EXPLORE_RADIUS_MILES;
        frameRadiusMiles(map, L, origin, radius);
        framedOriginRef.current = `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}`;
      } else if (currentClusters.length > 0) {
        fitMappedClusters(map, L, currentClusters);
        framedOriginRef.current = clustersFrameKey(currentClusters);
      } else {
        framedOriginRef.current = "waiting";
      }
      window.setTimeout(() => {
        onPendingRef.current?.(null);
      }, 200);
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    let map: import("leaflet").Map | null = null;
    const invalidateTimeouts: number[] = [];
    resetRef.current();

    async function mountMap() {
      const el = containerRef.current;
      if (!el) return;

      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      markersLayerRef.current = null;
      areaDotRef.current = null;
      pinMarkersRef.current = [];
      pinsSignatureRef.current = "";
      meMarkerKeyRef.current = "";
      framedOriginRef.current = "";

      const origin = areaCenterRef.current;
      const currentClusters = clustersRef.current;
      const start =
        origin ??
        (currentClusters[0]
          ? { latitude: currentClusters[0].latitude, longitude: currentClusters[0].longitude }
          : FALLBACK_CENTER);
      leafletRef.current = L;

      map = L.map(el, {
        center: [start.latitude, start.longitude],
        zoom: 11,
        zoomControl: false,
        attributionControl: true,
        dragging: !locked,
        touchZoom: !locked,
        doubleClickZoom: !locked,
        scrollWheelZoom: !locked,
        boxZoom: !locked,
        keyboard: !locked,
      });

      if (!locked) {
        L.control.zoom({ position: "topright" }).addTo(map);
      }

      const basemap = getExploreMapBasemap();
      const tiles = L.tileLayer(basemap.url, {
        maxZoom: basemap.maxZoom,
        detectRetina: basemap.detectRetina ?? false,
        ...(basemap.subdomains ? { subdomains: basemap.subdomains } : {}),
        className: `explore-map-tiles ${basemap.tileModifierClass}`,
        attribution: basemap.attribution,
      }).addTo(map);
      const noteTiles = () => {
        if (!revealedRef.current) noteBasemapSettledRef.current();
      };
      tiles.on("load", noteTiles);
      invalidateTimeouts.push(window.setTimeout(noteTiles, 1600));

      markersLayerRef.current = L.layerGroup().addTo(map);
      pinMarkersRef.current = [];
      pinsSignatureRef.current = "";
      meMarkerKeyRef.current = "";
      mapRef.current = map;

      suppressUntilRef.current = Date.now() + 400;
      applyLiveCamera(map, L);

      setMapEpoch((value) => value + 1);

      const onMoveEnd = () => {
        const userMoved = userMapGestureRef.current;
        userMapGestureRef.current = false;
        if (userMoved) rosterSettleUserRef.current = true;
        window.clearTimeout(rosterSettleTimerRef.current);
        rosterSettleTimerRef.current = window.setTimeout(() => {
          const wasUser = rosterSettleUserRef.current;
          rosterSettleUserRef.current = false;
          if (wasUser) noteUserMoveEndRef.current();
          else noteProgrammaticMoveEndRef.current();
        }, 180);
        emitPendingFromMap(map!);
        if (!revealedRef.current) noteBasemapSettledRef.current();
      };
      const onMoveStart = () => {
        if (Date.now() < suppressUntilRef.current && !userMapGestureRef.current) {
          return;
        }
        onMapSearchStartRef.current?.();
      };
      const onDragStart = () => {
        userMapGestureRef.current = true;
      };
      const onZoomStart = () => {
        if (Date.now() >= suppressUntilRef.current) {
          userMapGestureRef.current = true;
        }
      };
      const onMapClick = () => {
        if (Date.now() < suppressUntilRef.current) return;
        clearSelection();
      };

      map.on("moveend", onMoveEnd);
      map.on("movestart", onMoveStart);
      map.on("dragstart", onDragStart);
      map.on("zoomstart", onZoomStart);
      map.on("click", onMapClick);

      invalidateTimeouts.push(
        window.setTimeout(() => {
          if (cancelled || mapRef.current !== map || !map) return;
          if (!safeInvalidateMapSize(map)) return;
          if (leafletRef.current) {
            suppressUntilRef.current = Date.now() + 320;
            applyLiveCamera(map, leafletRef.current);
          }
        }, 80)
      );
      invalidateTimeouts.push(
        window.setTimeout(() => {
          if (cancelled || mapRef.current !== map || !map) return;
          safeInvalidateMapSize(map);
        }, 320)
      );
    }

    void mountMap();

    return () => {
      cancelled = true;
      for (const timeoutId of invalidateTimeouts) {
        window.clearTimeout(timeoutId);
      }
      framedOriginRef.current = "";
      markersLayerRef.current = null;
      areaDotRef.current = null;
      pinMarkersRef.current = [];
      pinsSignatureRef.current = "";
      meMarkerKeyRef.current = "";
      leafletRef.current = null;
      window.clearTimeout(rosterSettleTimerRef.current);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      } else if (map) {
        map.remove();
      }
    };
  }, [applyLiveCamera, emitPendingFromMap, locked, variant]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const enable = !locked && !mapPaused;
    try {
      map.dragging.disable();
      map.touchZoom.disable();
      map.doubleClickZoom.disable();
      map.scrollWheelZoom.disable();
      map.boxZoom.disable();
      map.keyboard.disable();
      document.body.classList.remove("leaflet-dragging", "leaflet-touch-zoom");
      document.documentElement.classList.remove(
        "leaflet-dragging",
        "leaflet-touch-zoom"
      );
    } catch {
      /* Leaflet internals */
    }
    if (enable) {
      map.dragging.enable();
      map.touchZoom.enable();
      map.doubleClickZoom.enable();
      map.scrollWheelZoom.enable();
      map.boxZoom.enable();
      map.keyboard.enable();
    }
    if (wasPausedRef.current && !mapPaused) {
      safeInvalidateMapSize(map, mapSizeKeyRef);
    }
    wasPausedRef.current = mapPaused;
  }, [locked, mapPaused, mapEpoch]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver(() => {
      const map = mapRef.current;
      const L = leafletRef.current;
      const el = containerRef.current;
      if (!map || !L || !el) return;
      const height = el.getBoundingClientRect().height;
      const previous = canvasHeightRef.current;
      const jumped = previous > 0 && Math.abs(height - previous) > 24;
      canvasHeightRef.current = height;
      const resized = safeInvalidateMapSize(map, mapSizeKeyRef);
      if (!resized && !jumped) return;
      if (!jumped || !resultFrameKeyRef.current || clustersRef.current.length === 0) {
        return;
      }
      framedOriginRef.current = "";
      applyLiveCamera(map, L);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [mapEpoch, variant, layoutEpoch]);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L || mapPaused) return;

    const key = resultFrameKey
      ? clusters.length > 0
        ? `results:${resultFrameKey}`
        : `results-wait:${resultFrameKey}`
      : areaCenter
        ? areaKey
        : clustersFrameKey(clusters);
    if (framedOriginRef.current === key) return;

    suppressMoves(280);
    applyLiveCamera(map, L);
  }, [
    areaCenter,
    areaKey,
    clusters,
    resultFrameKey,
    activeSearchArea?.radiusMiles,
    mapPaused,
    mapEpoch,
    applyLiveCamera,
    suppressMoves,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const layer = markersLayerRef.current;
    if (!map || !L || !layer) return;

    const meKey = userLocationDot
      ? `me:${userLocationDot.latitude.toFixed(4)},${userLocationDot.longitude.toFixed(4)}`
      : "me:none";
    const revealSignature = pinSignatureRef.current;
    const settleReveal = () => {
      void whenMapPinsPainted(containerRef.current).then(() => {
        if (pinSignatureRef.current !== revealSignature) return;
        markPinsPlacedRef.current(revealSignature);
      });
    };

    if (meMarkerKeyRef.current !== meKey) {
      meMarkerKeyRef.current = meKey;
      if (areaDotRef.current) {
        areaDotRef.current.remove();
        areaDotRef.current = null;
      }
      if (userLocationDot) {
        const meIcon = L.divIcon({
          className: "explore-map-me",
          html: '<span class="explore-map-me__dot" aria-hidden="true">ME</span>',
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        });
        areaDotRef.current = L.marker(
          [userLocationDot.latitude, userLocationDot.longitude],
          {
            icon: meIcon,
            interactive: false,
            keyboard: false,
            zIndexOffset: 600,
          }
        ).addTo(map);
      }
    }

    const signature = clustersPinSignature(clusters);
    if (pinsSignatureRef.current === signature) {
      settleReveal();
      return;
    }
    pinsSignatureRef.current = signature;

    const desired = new Map<string, ExploreMapCluster>();
    for (const cluster of clusters) {
      desired.set(exploreMapPinKey(cluster), cluster);
    }

    const kept: Array<{ key: string; marker: import("leaflet").Marker }> = [];
    for (const placed of pinMarkersRef.current) {
      if (desired.has(placed.key)) {
        desired.delete(placed.key);
        kept.push(placed);
      } else {
        placed.marker.remove();
      }
    }

    for (const [key, cluster] of desired) {
      const presentation = exploreMapPinPresentation(cluster);
      const pinHtml = buildExploreMapPinHtml(
        cluster,
        selectedClusterIdRef.current === cluster.id
      );
      const pinSize = presentation.size;
      const iconSize: [number, number] = [pinSize.width, pinSize.height];
      const iconAnchor: [number, number] = [pinSize.width / 2, pinSize.height];

      const pinIcon = L.divIcon({
        className: `explore-map-marker-container ${presentation.wide ? "explore-map-marker--cluster" : "explore-map-marker--single"}`,
        html: pinHtml,
        iconSize,
        iconAnchor,
      });

      const marker = L.marker([cluster.latitude, cluster.longitude], {
        icon: pinIcon,
        title: presentation.title,
      });

      const handlePinSelect = (e?: unknown) => {
        if (e && typeof e === "object" && "stopPropagation" in e) {
          (e as { stopPropagation: () => void }).stopPropagation();
        }
        selectCluster(cluster);
      };

      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        handlePinSelect(e);
      });

      marker.on("add", () => {
        const el = marker.getElement();
        if (!el) return;
        L.DomEvent.disableClickPropagation(el);
        bindExploreMapPinSelect(
          el,
          () => handlePinSelect(),
          () => warmExploreMapCluster(cluster, routerRef.current)
        );
      });

      layer.addLayer(marker);
      kept.push({ key, marker });
    }
    pinMarkersRef.current = kept;
    syncExploreMapPinSelection(
      containerRef.current,
      selectedClusterIdRef.current
    );
    settleReveal();
  }, [clusters, userLocationDot, mapEpoch, selectCluster]);

  useEffect(() => {
    safeInvalidateMapSize(mapRef.current, mapSizeKeyRef);
  }, [layoutEpoch]);

  useEffect(() => {
    if (revealed || !mapRef.current) return;
    const cap = window.setTimeout(() => {
      if (!revealedRef.current) noteBasemapSettledRef.current();
    }, 1100);
    return () => window.clearTimeout(cap);
  }, [frameToken, revealed, mapEpoch, noteBasemapSettled]);

  const handleRecenter = useCallback(() => {
    if (mapPaused) return;
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;
    suppressMoves(280);
    applyLiveCamera(map, L);
    onRecenterSearch?.();
  }, [onRecenterSearch, mapPaused, applyLiveCamera, suppressMoves]);

  const totalMappedTrainers = clusters.reduce((acc, c) => acc + c.count, 0);
  const missing = trainers.length - totalMappedTrainers;
  const showChrome = !locked && !mapPaused;
  const rootClass = [
    "explore-map",
    variant === "hero"
      ? "explore-map--hero"
      : variant === "split"
        ? "explore-map--split"
        : variant === "column"
          ? "explore-map--column"
          : "explore-map--panel",
    locked ? "explore-map--locked" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClass}>
      <div
        className="explore-map__stage"
        aria-busy={showVeil}
      >
        <div
          ref={containerRef}
          className="explore-map__canvas"
          role="img"
          aria-label="Map of specialists in this search area"
        />
        <ExploreMapVeil show={showVeil} />
        <ExploreMapBottomCard
          visibleSlides={cardSlides}
          selectedTrainerId={selectedTrainerId}
          selectedSlide={selectedSlide}
          gymAddress={gymClusterAddressLabel(pinnedGym)}
          onSelectTrainer={(trainerId) => {
            const cluster = clustersRef.current.find((item) =>
              item.trainers.some((trainer) => trainer.id === trainerId)
            );
            if (cluster) selectCluster(cluster, trainerId);
          }}
          onClose={clearSelection}
        />
        {searchLoading && revealed ? <ExploreMapSearchRing /> : null}
        {showChrome && revealed ? (
          <FastActivateButton
            className={cn(
              "smoac-control explore-map__recenter",
              variant === "hero" && "explore-map__recenter--hero"
            )}
            onActivate={handleRecenter}
            aria-label="Recenter map to your 12-mile search area"
          >
            <FoldedMapIcon className="explore-map__recenter-icon" />
          </FastActivateButton>
        ) : null}
      </div>
      {showNotes ? (
        clusters.length === 0 ? (
          <p className="explore-map__empty">
            {areaCenter
              ? "Showing your search area. Specialist pins appear when a city or ZIP can be resolved — profiles are unchanged."
              : "No mappable locations in these results yet. Specialists appear here once a city or ZIP can be resolved — profiles are unchanged."}
          </p>
        ) : missing > 0 ? (
          <p className="explore-map__note">
            Showing {totalMappedTrainers} of {trainers.length} on the map
            {missing === 1
              ? " · 1 without a resolvable location"
              : ` · ${missing} without a resolvable location`}
            .
          </p>
        ) : (
          <p className="explore-map__note">
            {totalMappedTrainers} specialist{totalMappedTrainers === 1 ? "" : "s"} in this
            area.
          </p>
        )
      ) : null}
    </div>
  );
}
