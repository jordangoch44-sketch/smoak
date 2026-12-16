"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
} from "@/lib/explore-map-area";
import {
  warmExploreMapCluster,
} from "@/lib/warm-trainer-profile-navigation";
import { bindExploreMapPopupProfileNav } from "@/lib/explore-map-profile-nav";
import { syncExploreMapPinSelection } from "@/lib/explore-map-pin-frame";
import {
  loadAppleMapKit,
  regionForRadiusMiles,
  type AppleMapKit,
} from "@/lib/apple-maps";
import { searchAppleFitnessCenters } from "@/lib/explore-map-apple-facilities";
import {
  buildExploreMapFacilityPinHtml,
  EXPLORE_FACILITY_PIN_SIZE,
  facilitiesVisibleAtLatitudeDelta,
  facilitySearchRadiusMeters,
  sameExploreMapFacilities,
  visibleFacilityPins,
  type ExploreMapFacility,
} from "@/lib/explore-map-facilities";
import {
  clusterTrainersForMap,
  clustersPinSignature,
  exploreMapPinKey,
  gymClusterAddressLabel,
  bindExploreMapPinSelect,
  buildExploreMapPinHtml,
  exploreMapPinPresentation,
  PIN_TAP_SLOP_PX,
  type ExploreMapCluster,
} from "@/lib/explore-map-clusters";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { cn } from "@/lib/utils";
import { ExploreMapBottomCard } from "./ExploreMapBottomCard";
import { ExploreMapFacilityCard } from "./ExploreMapFacilityCard";
import { ExploreMapSearchRing } from "./ExploreMapSearchRing";
import { ExploreMapVeil } from "./ExploreMapVeil";
import {
  useExploreMapOnline,
  whenMapPinsPainted,
} from "./useExploreMapOnline";
import type { ExploreMapArea, ExploreMapProps } from "./ExploreMapLeaflet";

type MapKitAnnotation = InstanceType<AppleMapKit["Annotation"]>;
type MapKitMap = InstanceType<AppleMapKit["Map"]>;
type PlacedApplePin = { key: string; annotation: MapKitAnnotation };

const FALLBACK_CENTER: ExploreMapArea = defaultMarketplaceCenter();

function pinNearPoint(
  root: ParentNode | null,
  x: number,
  y: number
): HTMLElement | null {
  if (!root) return null;
  let best: HTMLElement | null = null;
  let bestDistance = PIN_TAP_SLOP_PX;
  root.querySelectorAll(".explore-map-pin").forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const distance = Math.hypot(
      x - (rect.left + rect.width / 2),
      y - (rect.top + rect.height / 2)
    );
    if (distance < bestDistance) {
      best = node;
      bestDistance = distance;
    }
  });
  return best;
}

function clustersFrameKey(clusters: ExploreMapCluster[]): string {
  if (clusters.length === 0) return "clusters:empty";
  const first = clusters[0];
  const last = clusters[clusters.length - 1];
  return `clusters:${clusters.length}:${first.latitude.toFixed(3)},${first.longitude.toFixed(3)}:${last.latitude.toFixed(3)},${last.longitude.toFixed(3)}`;
}

const SELECTION_HOLD_MS = 400;

function applyAppleCamera(
  mapkit: AppleMapKit,
  map: MapKitMap,
  origin: ExploreMapArea | null | undefined,
  clusters: ExploreMapCluster[],
  radiusMiles: number,
  pinAnnotations: MapKitAnnotation[],
  fitResults = false,
  immediate = false
) {
  const place = (region: ReturnType<typeof regionForRadiusMiles>) => {
    if (immediate) {
      map.region = region;
      return;
    }
    map.setRegionAnimated(region, false);
  };
  if (fitResults && clusters.length > 0) {
    if (clusters.length === 1) {
      place(regionForRadiusMiles(mapkit, clusters[0], 4));
      return;
    }
    let minLat = clusters[0].latitude;
    let maxLat = clusters[0].latitude;
    let minLng = clusters[0].longitude;
    let maxLng = clusters[0].longitude;
    for (const cluster of clusters) {
      minLat = Math.min(minLat, cluster.latitude);
      maxLat = Math.max(maxLat, cluster.latitude);
      minLng = Math.min(minLng, cluster.longitude);
      maxLng = Math.max(maxLng, cluster.longitude);
    }
    const latDelta = Math.max(0.04, (maxLat - minLat) * 1.6);
    const lngDelta = Math.max(0.04, (maxLng - minLng) * 1.6);
    place(
      new mapkit.CoordinateRegion(
        new mapkit.Coordinate((minLat + maxLat) / 2, (minLng + maxLng) / 2),
        new mapkit.CoordinateSpan(latDelta, lngDelta)
      )
    );
    return;
  }
  if (origin) {
    place(regionForRadiusMiles(mapkit, origin, radiusMiles));
    return;
  }
  if (clusters.length === 1) {
    place(regionForRadiusMiles(mapkit, clusters[0], 4));
    return;
  }
  if (pinAnnotations.length > 0) {
    map.showItems(pinAnnotations, {
      animate: false,
      padding: { top: 36, right: 36, bottom: 36, left: 36 },
      minimumSpan: new mapkit.CoordinateSpan(0.04, 0.04),
    });
    return;
  }
  place(
    regionForRadiusMiles(mapkit, FALLBACK_CENTER, DEFAULT_EXPLORE_RADIUS_MILES)
  );
}

/**
 * MapKit JS sizes .mk-map-view with height: 100%, which stays 0px inside a
 * flex column unless CSS absolutely fills the canvas. After a real size
 * change, pin the view to the canvas box and reassign region so tiles load
 * (Leaflet’s invalidateSize equivalent). Do not fake window.resize — MapKit
 * ignores it when innerWidth/innerHeight did not change.
 */
function recaptureAppleMapSize(
  map: MapKitMap | null | undefined,
  container: HTMLElement | null | undefined,
  lastSizeKey: { current: string },
  suppressUntil?: { current: number }
): boolean {
  if (!map || !container?.isConnected) return false;
  const { width, height } = container.getBoundingClientRect();
  if (width <= 0 || height <= 0) return false;
  const key = `${Math.round(width)}x${Math.round(height)}`;
  if (key === lastSizeKey.current) return false;
  lastSizeKey.current = key;
  if (suppressUntil) {
    const until = Date.now() + 280;
    if (until > suppressUntil.current) suppressUntil.current = until;
  }
  const view = container.querySelector<HTMLElement>(".mk-map-view");
  if (view) {
    view.style.width = `${Math.round(width)}px`;
    view.style.height = `${Math.round(height)}px`;
  }
  try {
    const region = map.region;
    if (region) map.region = region;
    return true;
  } catch {
    lastSizeKey.current = "";
    return false;
  }
}

/**
 * Real Apple Maps (MapKit JS) — dark color scheme.
 * Option B multi-trainer clustering with avatar stack and horizontal carousel callouts.
 */
export function ExploreMapApple({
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
  const stageRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapKitMap | null>(null);
  const mapkitRef = useRef<AppleMapKit | null>(null);
  const placedPinsRef = useRef<PlacedApplePin[]>([]);
  const placedMeKeyRef = useRef("");
  const facilityAnnotationsRef = useRef<MapKitAnnotation[]>([]);
  const meAnnotationRef = useRef<MapKitAnnotation | null>(null);
  const framedOriginRef = useRef<string>("");
  const selectedCoordRef = useRef<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const selectedClusterIdRef = useRef<string | null>(null);
  const pinSelectGuardRef = useRef(0);
  const selectingRef = useRef(false);
  const mapTapRef = useRef<{ x: number; y: number } | null>(null);
  const pinPressRef = useRef<{
    x: number;
    y: number;
    clusterId: string;
  } | null>(null);
  const areaCenterRef = useRef(areaCenter);
  areaCenterRef.current = areaCenter;
  const activeSearchAreaRef = useRef(activeSearchArea);
  const resultFrameKeyRef = useRef(resultFrameKey);
  resultFrameKeyRef.current = resultFrameKey;
  activeSearchAreaRef.current = activeSearchArea;
  const onPendingRef = useRef(onPendingSearchAreaChange);
  onPendingRef.current = onPendingSearchAreaChange;
  const onMapSearchStartRef = useRef(onMapSearchStart);
  onMapSearchStartRef.current = onMapSearchStart;
  const suppressUntilRef = useRef(0);
  const [mapEpoch, setMapEpoch] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedTrainerId, setSelectedTrainerId] = useState<string | null>(null);
  const [pinnedGymId, setPinnedGymId] = useState<string | null>(null);
  const [facilities, setFacilities] = useState<ExploreMapFacility[]>([]);
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);
  const selectedTrainerIdRef = useRef<string | null>(null);
  selectedTrainerIdRef.current = selectedTrainerId;
  const facilitiesRef = useRef(facilities);
  facilitiesRef.current = facilities;
  const selectedFacilityIdRef = useRef<string | null>(null);
  const facilitySearchRef = useRef<{
    key: string;
    places: ExploreMapFacility[];
  }>({ key: "", places: [] });
  const facilityRequestRef = useRef(0);
  const facilityTimerRef = useRef(0);
  const facilityGenerationRef = useRef(0);
  const nativeFitnessHiddenRef = useRef(false);
  const originalPoiFilterRef = useRef<
    MapKitMap["pointOfInterestFilter"] | undefined
  >(undefined);
  const placeFacilityPinsRef = useRef<() => void>(() => {});
  const selectFacilityRef = useRef<(facility: ExploreMapFacility) => void>(
    () => {}
  );
  const frozenCameraRef = useRef<{
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
    until: number;
  } | null>(null);
  const restoringCameraRef = useRef(false);
  const userMapGestureRef = useRef(false);
  const userRegionRef = useRef(false);
  const mapPressRef = useRef<{ x: number; y: number } | null>(null);
  const rosterSettleTimerRef = useRef(0);
  const rosterSettleUserRef = useRef(false);
  const pinsSignatureRef = useRef("");
  const placeApplePinsRef = useRef<() => void>(() => {});
  const selectClusterRef = useRef<
    (cluster: ExploreMapCluster, trainerId?: string) => void
  >(() => {});
  const clearSelectionRef = useRef<() => void>(() => {});
  const userLocationDotRef = useRef(userLocationDot);
  userLocationDotRef.current = userLocationDot;
  const profileSheetOpen = useProfileSheetOpen();
  const locationGateOpen = useSiteLocationGateOpen();
  const mapPaused = profileSheetOpen || locationGateOpen;
  const layoutEpoch = useExploreMapLayoutEpoch();
  const wasPausedRef = useRef(false);
  const mapSizeKeyRef = useRef("");
  const canvasHeightRef = useRef(0);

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
    markFailed,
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
  const markFailedRef = useRef(markFailed);
  markFailedRef.current = markFailed;

  const readViewport = useCallback(() => {
    const map = mapRef.current;
    const region = map?.region;
    const center = region?.center;
    if (!map || !region || !center) return null;
    const bounds = region.toBoundingRegion();
    return {
      north: bounds.northLatitude,
      south: bounds.southLatitude,
      east: bounds.eastLongitude,
      west: bounds.westLongitude,
      centerLatitude: center.latitude,
      centerLongitude: center.longitude,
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

  const rememberCamera = useCallback(() => {
    if (frozenCameraRef.current && Date.now() < frozenCameraRef.current.until) {
      return;
    }
    const map = mapRef.current;
    const region = map?.region;
    const center = region?.center;
    const span = region?.span;
    if (!center || !span) return;
    const until = Date.now() + 500;
    frozenCameraRef.current = {
      latitude: center.latitude,
      longitude: center.longitude,
      latitudeDelta: span.latitudeDelta,
      longitudeDelta: span.longitudeDelta,
      until,
    };
    if (until > suppressUntilRef.current) suppressUntilRef.current = until;
  }, []);
  const rememberCameraRef = useRef(rememberCamera);
  rememberCameraRef.current = rememberCamera;

  const restoreFrozenCamera = useCallback(() => {
    const lock = frozenCameraRef.current;
    const map = mapRef.current;
    const mapkit = mapkitRef.current;
    if (!lock || !map || !mapkit || Date.now() > lock.until) return;
    if (restoringCameraRef.current) return;
    const center = map.region?.center;
    const span = map.region?.span;
    if (!center || !span) return;
    const drifted =
      Math.abs(center.latitude - lock.latitude) > 1e-7 ||
      Math.abs(center.longitude - lock.longitude) > 1e-7 ||
      Math.abs(span.latitudeDelta - lock.latitudeDelta) > 1e-7 ||
      Math.abs(span.longitudeDelta - lock.longitudeDelta) > 1e-7;
    if (!drifted) return;
    restoringCameraRef.current = true;
    try {
      map.region = new mapkit.CoordinateRegion(
        new mapkit.Coordinate(lock.latitude, lock.longitude),
        new mapkit.CoordinateSpan(lock.latitudeDelta, lock.longitudeDelta)
      );
    } catch {
      /* map is tearing down */
    } finally {
      restoringCameraRef.current = false;
    }
  }, []);
  const restoreFrozenCameraRef = useRef(restoreFrozenCamera);
  restoreFrozenCameraRef.current = restoreFrozenCamera;

  const scheduleRosterSettle = useCallback((userMoved: boolean) => {
    if (userMoved) rosterSettleUserRef.current = true;
    window.clearTimeout(rosterSettleTimerRef.current);
    rosterSettleTimerRef.current = window.setTimeout(() => {
      const wasUser = rosterSettleUserRef.current;
      rosterSettleUserRef.current = false;
      userRegionRef.current = false;
      if (wasUser) noteUserMoveEndRef.current();
      else noteProgrammaticMoveEndRef.current();
    }, 180);
  }, []);
  const scheduleRosterSettleRef = useRef(scheduleRosterSettle);
  scheduleRosterSettleRef.current = scheduleRosterSettle;

  const trainersRef = useRef(trainers);
  trainersRef.current = trainers;

  const clearSelection = useCallback(() => {
    selectedCoordRef.current = null;
    selectedClusterIdRef.current = null;
    selectedFacilityIdRef.current = null;
    frozenCameraRef.current = null;
    setSelectedTrainerId(null);
    setPinnedGymId(null);
    setSelectedFacilityId(null);
    syncExploreMapPinSelection(stageRef.current, null);
  }, []);

  const selectCluster = useCallback(
    (cluster: ExploreMapCluster, trainerId?: string) => {
      if (selectingRef.current) return;
      selectingRef.current = true;
      try {
        rememberCamera();
        const nextTrainerId = trainerId ?? cluster.primaryTrainer.id;
        const clusterChanged = selectedClusterIdRef.current !== cluster.id;
        pinSelectGuardRef.current = Date.now() + SELECTION_HOLD_MS;
        if (selectedTrainerIdRef.current !== nextTrainerId) {
          selectedTrainerIdRef.current = nextTrainerId;
          setSelectedTrainerId(nextTrainerId);
        }
        selectedClusterIdRef.current = cluster.id;
        selectedFacilityIdRef.current = null;
        setSelectedFacilityId(null);
        if (trainerId == null) {
          setPinnedGymId(cluster.kind === "gym" ? cluster.id : null);
        }
        if (clusterChanged) {
          selectedCoordRef.current = {
            latitude: cluster.latitude,
            longitude: cluster.longitude,
          };
          warmExploreMapCluster(cluster, routerRef.current);
        }
        syncExploreMapPinSelection(stageRef.current, cluster.id);
      } finally {
        selectingRef.current = false;
      }
    },
    [rememberCamera]
  );
  const selectFacility = useCallback(
    (facility: ExploreMapFacility) => {
      if (selectingRef.current) return;
      selectingRef.current = true;
      try {
        rememberCamera();
        pinSelectGuardRef.current = Date.now() + SELECTION_HOLD_MS;
        selectedTrainerIdRef.current = null;
        selectedClusterIdRef.current = null;
        selectedFacilityIdRef.current = facility.id;
        setSelectedTrainerId(null);
        setPinnedGymId(null);
        setSelectedFacilityId(facility.id);
        selectedCoordRef.current = {
          latitude: facility.latitude,
          longitude: facility.longitude,
        };
        syncExploreMapPinSelection(stageRef.current, facility.id);
      } finally {
        selectingRef.current = false;
      }
    },
    [rememberCamera]
  );
  selectClusterRef.current = selectCluster;
  selectFacilityRef.current = selectFacility;
  clearSelectionRef.current = clearSelection;

  const publishFacilities = useCallback((next: ExploreMapFacility[]) => {
    setFacilities((current) =>
      sameExploreMapFacilities(current, next) ? current : next
    );
  }, []);

  const scheduleFacilityRefresh = useCallback(() => {
    const map = mapRef.current;
    const mapkit = mapkitRef.current;
    if (!map || !mapkit || locked) return;
    const center = map.region?.center;
    const span = map.region?.span;
    if (!center || !span) return;
    const latitudeDelta = span.latitudeDelta;
    const viewport = readViewport();
    if (!facilitiesVisibleAtLatitudeDelta(latitudeDelta) || !viewport) {
      window.clearTimeout(facilityTimerRef.current);
      facilityRequestRef.current += 1;
      facilitySearchRef.current = { key: "", places: [] };
      publishFacilities([]);
      return;
    }

    const radius = facilitySearchRadiusMeters(latitudeDelta);
    const key = `${center.latitude.toFixed(2)}:${center.longitude.toFixed(2)}:${Math.round(radius / 500)}`;
    const cached = facilitySearchRef.current;
    if (cached.places.length > 0) {
      publishFacilities(
        visibleFacilityPins({
          places: cached.places,
          clusters: clustersRef.current,
          latitudeDelta,
          viewport,
        })
      );
    }
    if (cached.key === key) return;

    const requestId = facilityRequestRef.current + 1;
    facilityRequestRef.current = requestId;
    const generation = facilityGenerationRef.current;
    window.clearTimeout(facilityTimerRef.current);
    facilityTimerRef.current = window.setTimeout(() => {
      void searchAppleFitnessCenters(mapkit, center, latitudeDelta).then(
        (places) => {
          if (
            requestId !== facilityRequestRef.current ||
            generation !== facilityGenerationRef.current ||
            !mapRef.current
          ) {
            return;
          }
          facilitySearchRef.current = { key, places };
          const live = mapRef.current.region;
          const liveDelta = live?.span?.latitudeDelta;
          const liveView = readViewport();
          if (
            liveDelta == null ||
            !liveView ||
            !facilitiesVisibleAtLatitudeDelta(liveDelta)
          ) {
            publishFacilities([]);
            return;
          }
          publishFacilities(
            visibleFacilityPins({
              places,
              clusters: clustersRef.current,
              latitudeDelta: liveDelta,
              viewport: liveView,
            })
          );
        }
      );
    }, 400);
  }, [locked, publishFacilities, readViewport]);
  const scheduleFacilityRefreshRef = useRef(scheduleFacilityRefresh);
  scheduleFacilityRefreshRef.current = scheduleFacilityRefresh;

  useEffect(() => {
    const trainerId = selectedTrainerIdRef.current;
    if (selectedFacilityIdRef.current) return;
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
      syncExploreMapPinSelection(stageRef.current, home.id);
    }
  }, [clusters, clearSelection]);

  useEffect(() => {
    const highlight = selectedFacilityId ?? selectedTrainerId;
    if (!highlight) return;
    const apply = () => {
      const id = selectedFacilityIdRef.current ?? selectedClusterIdRef.current;
      if (!id) return;
      syncExploreMapPinSelection(stageRef.current, id);
    };
    apply();
    const root = stageRef.current;
    const container = root?.querySelector(".mk-annotation-container") ?? root;
    const observer =
      container instanceof HTMLElement
        ? new MutationObserver(apply)
        : null;
    observer?.observe(container as HTMLElement, {
      childList: true,
      subtree: true,
    });
    return () => observer?.disconnect();
  }, [selectedFacilityId, selectedTrainerId, mapEpoch]);

  useEffect(() => {
    const root = stageRef.current;
    if (!root) return;

    function onPinActivate(event: Event) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest(
          ".explore-map-callout, .explore-map-popup-wrap, .explore-bottom-card-dock, .smoac-control"
        )
      ) {
        return;
      }
      if (
        event instanceof PointerEvent &&
        event.pointerType === "mouse" &&
        event.button !== 0
      ) {
        return;
      }

      const pinEl =
        target.closest<HTMLElement>(".explore-map-pin") ??
        (event instanceof PointerEvent
          ? pinNearPoint(stageRef.current, event.clientX, event.clientY)
          : null);
      const clusterId =
        pinEl?.getAttribute("data-cluster-id") ??
        pinPressRef.current?.clusterId ??
        null;
      if (!clusterId) return;

      if (event instanceof PointerEvent) {
        const press = pinPressRef.current;
        if (
          press &&
          Math.hypot(event.clientX - press.x, event.clientY - press.y) >
            PIN_TAP_SLOP_PX
        ) {
          pinPressRef.current = null;
          return;
        }
      }
      pinPressRef.current = null;

      const cluster = clustersRef.current.find((c) => c.id === clusterId);
      if (cluster) {
        event.preventDefault();
        event.stopPropagation();
        selectCluster(cluster);
        return;
      }
      const facility = facilitiesRef.current.find((item) => item.id === clusterId);
      if (!facility) return;
      event.preventDefault();
      event.stopPropagation();
      selectFacilityRef.current(facility);
    }

    /** Tap / drag outside the card or pin dismisses the callout. */
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest(
          ".explore-map-callout, .explore-bottom-card-dock, .explore-bottom-card, .explore-bottom-card__carousel, .explore-map-cluster-popup__carousel"
        )
      ) {
        return;
      }
      const pressedPin =
        target.closest<HTMLElement>(".explore-map-pin") ??
        pinNearPoint(stageRef.current, event.clientX, event.clientY);
      if (
        pressedPin ||
        target.closest(".explore-map-annotation-wrapper")
      ) {
        pinSelectGuardRef.current = Date.now() + SELECTION_HOLD_MS;
        const pinEl = pressedPin;
        const clusterId = pinEl?.getAttribute("data-cluster-id");
        if (clusterId) {
          rememberCameraRef.current();
          pinPressRef.current = {
            x: event.clientX,
            y: event.clientY,
            clusterId,
          };
          const cluster = clustersRef.current.find((c) => c.id === clusterId);
          if (cluster) warmExploreMapCluster(cluster, routerRef.current);
        }
        return;
      }
      pinPressRef.current = null;
      if (
        target.closest(
          ".explore-map__recenter, .smoac-control"
        )
      ) {
        return;
      }
      mapPressRef.current = { x: event.clientX, y: event.clientY };
      mapTapRef.current = { x: event.clientX, y: event.clientY };
    }

    function onMapPointerMove(event: PointerEvent) {
      const press = mapPressRef.current;
      if (!press) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) {
        userMapGestureRef.current = true;
      }
    }

    function onMapPointerUp(event: PointerEvent) {
      mapPressRef.current = null;
      const tap = mapTapRef.current;
      mapTapRef.current = null;
      if (!tap) return;
      if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 12) return;
      window.setTimeout(() => {
        if (Date.now() < pinSelectGuardRef.current) return;
        clearSelection();
      }, 50);
    }

    const unbindPopupNav = bindExploreMapPopupProfileNav(
      root,
      () => trainersRef.current,
      router,
      clearSelection
    );
    const onMapPointerCancel = () => {
      mapTapRef.current = null;
      mapPressRef.current = null;
    };
    root.addEventListener("pointerup", onPinActivate, true);
    root.addEventListener("pointerdown", onPointerDown, true);
    root.addEventListener("pointermove", onMapPointerMove, true);
    root.addEventListener("pointerup", onMapPointerUp, true);
    root.addEventListener("pointercancel", onMapPointerCancel, true);
    return () => {
      unbindPopupNav();
      root.removeEventListener("pointerup", onPinActivate, true);
      root.removeEventListener("pointerdown", onPointerDown, true);
      root.removeEventListener("pointermove", onMapPointerMove, true);
      root.removeEventListener("pointerup", onMapPointerUp, true);
      root.removeEventListener("pointercancel", onMapPointerCancel, true);
    };
  }, [router, clearSelection, selectCluster, mapEpoch]);

  const areaKey = areaCenter
    ? `${areaCenter.latitude.toFixed(4)},${areaCenter.longitude.toFixed(4)}`
    : "";

  const suppressMoves = useCallback((ms = 220) => {
    const until = Date.now() + ms;
    if (until > suppressUntilRef.current) suppressUntilRef.current = until;
  }, []);

  const emitPendingFromMap = useCallback((map: MapKitMap) => {
    if (Date.now() < suppressUntilRef.current) return;
    const region = map.region;
    const center = region.center;
    const bounds = region.toBoundingRegion();
    const viewport = searchAreaFromMapViewport(
      center.latitude,
      center.longitude,
      bounds.northLatitude,
      bounds.eastLongitude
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

  const applyLiveCamera = useCallback((immediate = false) => {
    const mapkit = mapkitRef.current;
    const map = mapRef.current;
    if (!mapkit || !map) return;
    const origin = areaCenterRef.current;
    const currentClusters = clustersRef.current;
    const radius =
      activeSearchAreaRef.current?.radiusMiles ?? DEFAULT_EXPLORE_RADIUS_MILES;
    const cameraHold = Date.now() + (immediate ? 400 : 1000);
    if (cameraHold > suppressUntilRef.current) {
      suppressUntilRef.current = cameraHold;
    }
    const fitResults = Boolean(
      resultFrameKeyRef.current && currentClusters.length > 0
    );
    applyAppleCamera(
      mapkit,
      map,
      origin,
      currentClusters,
      radius,
      placedPinsRef.current.map((pin) => pin.annotation),
      fitResults,
      immediate
    );
    if (fitResults) {
      framedOriginRef.current = `results:${resultFrameKeyRef.current}`;
    } else if (resultFrameKeyRef.current) {
      framedOriginRef.current = `results-wait:${resultFrameKeyRef.current}`;
    } else if (origin) {
      framedOriginRef.current = `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}`;
    } else if (currentClusters.length > 0) {
      framedOriginRef.current = clustersFrameKey(currentClusters);
    } else {
      framedOriginRef.current = "waiting";
    }
    window.setTimeout(() => {
      onPendingRef.current?.(null);
    }, 200);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let map: MapKitMap | null = null;
    let basemapCap = 0;
    resetRef.current();

    async function mountMap() {
      const el = containerRef.current;
      if (!el) return;

      try {
        const mapkit = await loadAppleMapKit();
        if (cancelled || !containerRef.current) return;
        mapkitRef.current = mapkit;
        setLoadError(null);

        if (mapRef.current) {
          mapRef.current.destroy();
          mapRef.current = null;
        }
        placedPinsRef.current = [];
        placedMeKeyRef.current = "";
        meAnnotationRef.current = null;
        framedOriginRef.current = "";
        pinsSignatureRef.current = "";
        clearSelection();

        const origin = areaCenterRef.current;
        const currentClusters = clustersRef.current;
        const start =
          origin ??
          (currentClusters[0]
            ? { latitude: currentClusters[0].latitude, longitude: currentClusters[0].longitude }
            : FALLBACK_CENTER);

        map = new mapkit.Map(el, {
          center: new mapkit.Coordinate(start.latitude, start.longitude),
          colorScheme: mapkit.ColorScheme.Dark,
          isScrollEnabled: !locked && !mapPaused,
          isZoomEnabled: !locked && !mapPaused,
          isRotationEnabled: false,
          showsZoomControl: !locked,
          showsMapTypeControl: false,
          showsUserLocationControl: false,
          showsCompass: mapkit.FeatureVisibility.Hidden,
          showsScale: mapkit.FeatureVisibility.Hidden,
          showsPointsOfInterest: true,
        });

        mapRef.current = map;
        mapSizeKeyRef.current = "";
        const onBootFrame = () => {
          if (!revealedRef.current) noteBasemapSettledRef.current();
        };
        map.addEventListener("region-change-end", onBootFrame);

        const onRegionChangeStart = () => {
          const userGesture =
            userMapGestureRef.current || userRegionRef.current;
          if (userGesture) {
            userMapGestureRef.current = false;
            frozenCameraRef.current = null;
            if (!userRegionRef.current) {
              userRegionRef.current = true;
              if (
                Date.now() >= suppressUntilRef.current &&
                Date.now() >= pinSelectGuardRef.current
              ) {
                onMapSearchStartRef.current?.();
              }
            }
            return;
          }
          if (
            frozenCameraRef.current &&
            Date.now() < frozenCameraRef.current.until
          ) {
            restoreFrozenCameraRef.current();
            return;
          }
          if (Date.now() < suppressUntilRef.current) return;
          if (Date.now() < pinSelectGuardRef.current) return;
          userRegionRef.current = true;
          onMapSearchStartRef.current?.();
        };
        const onRegionChangeEnd = () => {
          if (!mapRef.current) return;
          syncExploreMapPinSelection(
            stageRef.current,
            selectedFacilityIdRef.current ?? selectedClusterIdRef.current
          );
          const userMoved = userRegionRef.current;
          scheduleRosterSettleRef.current(userMoved);
          emitPendingFromMap(mapRef.current);
          scheduleFacilityRefreshRef.current();
        };
        placeApplePinsRef.current();
        suppressUntilRef.current = Date.now() + 400;
        applyLiveCamera(true);
        recaptureAppleMapSize(map, el, mapSizeKeyRef, suppressUntilRef);
        setMapEpoch((value) => value + 1);
        map.addEventListener("region-change-start", onRegionChangeStart);
        map.addEventListener("region-change-end", onRegionChangeEnd);
        basemapCap = window.setTimeout(() => {
          if (!cancelled && !revealedRef.current) noteBasemapSettledRef.current();
        }, 1600);
        scheduleFacilityRefreshRef.current();
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : "Could not load Apple Maps";
        setLoadError(message);
        markFailedRef.current();
      }
    }

    void mountMap();

    return () => {
      cancelled = true;
      window.clearTimeout(basemapCap);
      framedOriginRef.current = "";
      facilityGenerationRef.current += 1;
      nativeFitnessHiddenRef.current = false;
      originalPoiFilterRef.current = undefined;
      window.clearTimeout(facilityTimerRef.current);
      window.clearTimeout(rosterSettleTimerRef.current);
      placedPinsRef.current = [];
      placedMeKeyRef.current = "";
      facilityAnnotationsRef.current = [];
      meAnnotationRef.current = null;
      mapkitRef.current = null;
      selectedCoordRef.current = null;
      selectedClusterIdRef.current = null;
      selectedFacilityIdRef.current = null;
      if (mapRef.current) {
        mapRef.current.destroy();
        mapRef.current = null;
      } else if (map) {
        map.destroy();
      }
    };
  }, [
    applyLiveCamera,
    clearSelection,
    emitPendingFromMap,
    locked,
    variant,
  ]);

  useEffect(() => {
    if (revealed || !mapRef.current) return;
    const cap = window.setTimeout(() => {
      if (!revealedRef.current) noteBasemapSettledRef.current();
    }, 1100);
    return () => window.clearTimeout(cap);
  }, [frameToken, revealed, mapEpoch, noteBasemapSettled]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const enable = !locked && !mapPaused;
    map.isScrollEnabled = enable;
    map.isZoomEnabled = enable;
    if (wasPausedRef.current && !mapPaused) {
      /*
       * Sheet close used to wipe the size key, which reassigned the same
       * region and reloaded every tile (the full-map flash). Recapture only
       * when the box actually changed.
       */
      recaptureAppleMapSize(
        map,
        containerRef.current,
        mapSizeKeyRef,
        suppressUntilRef
      );
    }
    wasPausedRef.current = mapPaused;
  }, [locked, mapPaused, mapEpoch]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver(() => {
      const map = mapRef.current;
      if (!map) return;
      const height = el.getBoundingClientRect().height;
      const previous = canvasHeightRef.current;
      /*
       * A new observer (profile sheet close notifies layout) must not treat
       * the current height as a jump from 0 — that reframed the search and
       * reloaded the basemap.
       */
      const jumped = previous > 0 && Math.abs(height - previous) > 24;
      canvasHeightRef.current = height;
      recaptureAppleMapSize(map, el, mapSizeKeyRef, suppressUntilRef);
      if (!jumped || !resultFrameKeyRef.current || clustersRef.current.length === 0) {
        return;
      }
      framedOriginRef.current = "";
      applyLiveCamera(true);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [mapEpoch, variant, layoutEpoch]);

  useEffect(() => {
    recaptureAppleMapSize(
      mapRef.current,
      containerRef.current,
      mapSizeKeyRef,
      suppressUntilRef
    );
  }, [layoutEpoch]);

  useEffect(() => {
    const map = mapRef.current;
    const mapkit = mapkitRef.current;
    if (!map || !mapkit || mapPaused) return;

    const key = resultFrameKey
      ? clusters.length > 0
        ? `results:${resultFrameKey}`
        : `results-wait:${resultFrameKey}`
      : areaCenter
        ? areaKey
        : clustersFrameKey(clusters);
    if (framedOriginRef.current === key) return;

    suppressMoves(280);
    applyLiveCamera();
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

  placeApplePinsRef.current = () => {
    const map = mapRef.current;
    const mapkit = mapkitRef.current;
    if (!map || !mapkit) return;

    const pinClusters = clustersRef.current;
    const meDot = userLocationDotRef.current;
    const meKey = meDot
      ? `me:${meDot.latitude.toFixed(4)},${meDot.longitude.toFixed(4)}`
      : "me:none";
    const settleReveal = () => {
      const revealSignature = pinSignatureRef.current;
      void whenMapPinsPainted(stageRef.current).then(() => {
        if (pinSignatureRef.current !== revealSignature) return;
        markPinsPlacedRef.current(revealSignature);
      });
    };

    if (placedMeKeyRef.current !== meKey) {
      placedMeKeyRef.current = meKey;
      if (meAnnotationRef.current) {
        map.removeAnnotation(meAnnotationRef.current);
        meAnnotationRef.current = null;
      }
      if (meDot) {
        const me = new mapkit.Annotation(
          new mapkit.Coordinate(meDot.latitude, meDot.longitude),
          () => {
            const el = document.createElement("div");
            el.className = "explore-map-me";
            el.innerHTML =
              '<span class="explore-map-me__dot" aria-hidden="true">ME</span>';
            return el;
          },
          {
            title: "You",
            calloutEnabled: false,
            animates: false,
            size: { width: 32, height: 32 },
            anchorOffset: new DOMPoint(0, 0),
          }
        );
        map.addAnnotation(me);
        meAnnotationRef.current = me;
      }
    }

    const signature = clustersPinSignature(pinClusters);
    if (pinsSignatureRef.current === signature) {
      settleReveal();
      return;
    }
    pinsSignatureRef.current = signature;

    const desired = new Map<string, ExploreMapCluster>();
    for (const cluster of pinClusters) {
      desired.set(exploreMapPinKey(cluster), cluster);
    }

    const kept: PlacedApplePin[] = [];
    const removed: MapKitAnnotation[] = [];
    for (const placed of placedPinsRef.current) {
      if (desired.has(placed.key)) {
        desired.delete(placed.key);
        kept.push(placed);
      } else {
        removed.push(placed.annotation);
      }
    }
    if (removed.length > 0) {
      map.removeAnnotations(removed);
    }

    const added: MapKitAnnotation[] = [];
    for (const [key, cluster] of desired) {
      const presentation = exploreMapPinPresentation(cluster);
      let pinElement: HTMLDivElement | null = null;

      const annotation = new mapkit.Annotation(
        new mapkit.Coordinate(cluster.latitude, cluster.longitude),
        () => {
          if (pinElement) return pinElement;
          const selected = selectedClusterIdRef.current === cluster.id;
          const el = document.createElement("div");
          el.className = `explore-map-annotation-wrapper ${presentation.wide ? "explore-map-annotation-wrapper--cluster" : "explore-map-annotation-wrapper--single"}${selected ? " explore-map-pin-frame--selected" : ""}`;
          el.innerHTML = buildExploreMapPinHtml(cluster, selected);

          bindExploreMapPinSelect(
            el,
            () => selectClusterRef.current(cluster),
            () => {
              pinSelectGuardRef.current = Date.now() + SELECTION_HOLD_MS;
              warmExploreMapCluster(cluster, routerRef.current);
            }
          );

          pinElement = el;
          return el;
        },
        {
          title: presentation.title,
          accessibilityLabel: presentation.accessibilityLabel,
          data: { clusterId: cluster.id },
          animates: false,
          size: presentation.size,
          anchorOffset: new DOMPoint(0, -presentation.size.height / 2),
          calloutEnabled: false,
          collisionMode: mapkit.AnnotationCollisionMode.None,
          displayPriority: mapkit.AnnotationDisplayPriority.Required,
        }
      );

      annotation.addEventListener("select", () => {
        rememberCameraRef.current();
        try {
          annotation.selected = false;
        } catch {
          /* MapKit already dropped the annotation */
        }
        selectClusterRef.current(cluster);
      });

      added.push(annotation);
      kept.push({ key, annotation });
    }

    if (added.length > 0) {
      map.addAnnotations(added);
    }
    placedPinsRef.current = kept;
    syncExploreMapPinSelection(
      stageRef.current,
      selectedFacilityIdRef.current ?? selectedClusterIdRef.current
    );

    const selectedTrainerIdNow = selectedTrainerIdRef.current;
    const selectedClusterNow = pinClusters.find(
      (cluster) => cluster.id === selectedClusterIdRef.current
    );
    const selectedByTrainer = selectedTrainerIdNow
      ? pinClusters.find((cluster) =>
          cluster.trainers.some((trainer) => trainer.id === selectedTrainerIdNow)
        )
      : undefined;
    if (selectedFacilityIdRef.current) {
      syncExploreMapPinSelection(stageRef.current, selectedFacilityIdRef.current);
    } else if (selectedClusterIdRef.current && !selectedClusterNow && !selectedByTrainer) {
      clearSelectionRef.current();
    } else if (selectedByTrainer && selectedClusterIdRef.current !== selectedByTrainer.id) {
      selectedClusterIdRef.current = selectedByTrainer.id;
      syncExploreMapPinSelection(stageRef.current, selectedByTrainer.id);
    }
    settleReveal();
  };

  useEffect(() => {
    placeApplePinsRef.current();
  }, [clusters, userLocationDot, mapEpoch]);

  placeFacilityPinsRef.current = () => {
    const map = mapRef.current;
    const mapkit = mapkitRef.current;
    if (!map || !mapkit) return;

    if (facilityAnnotationsRef.current.length > 0) {
      map.removeAnnotations(facilityAnnotationsRef.current);
      facilityAnnotationsRef.current = [];
    }

    const nextPins: MapKitAnnotation[] = [];
    for (const facility of facilitiesRef.current) {
      const annotation = new mapkit.Annotation(
        new mapkit.Coordinate(facility.latitude, facility.longitude),
        () => {
          const selected = selectedFacilityIdRef.current === facility.id;
          const el = document.createElement("div");
          el.className = `explore-map-annotation-wrapper explore-map-annotation-wrapper--single${selected ? " explore-map-pin-frame--selected" : ""}`;
          el.innerHTML = buildExploreMapFacilityPinHtml(facility, selected);
          bindExploreMapPinSelect(el, () => selectFacilityRef.current(facility), () => {
            pinSelectGuardRef.current = Date.now() + SELECTION_HOLD_MS;
          });
          return el;
        },
        {
          title: facility.name,
          accessibilityLabel: facility.name,
          data: { clusterId: facility.id },
          animates: false,
          size: EXPLORE_FACILITY_PIN_SIZE,
          anchorOffset: new DOMPoint(0, -EXPLORE_FACILITY_PIN_SIZE.height / 2),
          calloutEnabled: false,
          collisionMode: mapkit.AnnotationCollisionMode.None,
          displayPriority: mapkit.AnnotationDisplayPriority.Low,
        }
      );

      annotation.addEventListener("select", () => {
        rememberCameraRef.current();
        try {
          annotation.selected = false;
        } catch {
          /* MapKit already dropped the annotation */
        }
        selectFacilityRef.current(facility);
      });

      nextPins.push(annotation);
    }

    if (nextPins.length > 0) {
      map.addAnnotations(nextPins);
    }
    facilityAnnotationsRef.current = nextPins;
    syncExploreMapPinSelection(
      stageRef.current,
      selectedFacilityIdRef.current ?? selectedClusterIdRef.current
    );
  };

  useEffect(() => {
    placeFacilityPinsRef.current();
  }, [facilities, mapEpoch]);

  useEffect(() => {
    const cached = facilitySearchRef.current;
    const delta = mapRef.current?.region?.span?.latitudeDelta;
    const viewport = readViewport();
    if (!cached.places.length || delta == null || !viewport) return;
    publishFacilities(
      visibleFacilityPins({
        places: cached.places,
        clusters,
        latitudeDelta: delta,
        viewport,
      })
    );
  }, [clusters, publishFacilities, readViewport]);

  useEffect(() => {
    const id = selectedFacilityIdRef.current;
    if (!id) return;
    if (facilities.some((facility) => facility.id === id)) return;
    selectedFacilityIdRef.current = null;
    setSelectedFacilityId(null);
    syncExploreMapPinSelection(stageRef.current, selectedClusterIdRef.current);
  }, [facilities]);

  useEffect(() => {
    const map = mapRef.current;
    const mapkit = mapkitRef.current;
    if (!map || !mapkit) return;
    const hide = facilities.length > 0;
    if (nativeFitnessHiddenRef.current === hide) return;
    if (originalPoiFilterRef.current === undefined) {
      originalPoiFilterRef.current = map.pointOfInterestFilter;
    }
    nativeFitnessHiddenRef.current = hide;
    map.pointOfInterestFilter = hide
      ? mapkit.PointOfInterestFilter.excluding([
          mapkit.PointOfInterestCategory.FitnessCenter,
        ])
      : originalPoiFilterRef.current;
  }, [facilities, mapEpoch]);

  const selectedFacility =
    facilities.find((facility) => facility.id === selectedFacilityId) ?? null;

  const handleRecenter = useCallback(() => {
    if (mapPaused) return;
    if (!mapRef.current || !mapkitRef.current) return;
    suppressMoves(280);
    applyLiveCamera();
    onRecenterSearch?.();
  }, [onRecenterSearch, mapPaused, applyLiveCamera, suppressMoves]);

  const totalMappedTrainers = clusters.reduce((acc, c) => acc + c.count, 0);
  const missing = trainers.length - totalMappedTrainers;
  const showChrome = !locked && !mapPaused;
  const rootClass = [
    "explore-map",
    "explore-map--apple",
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
      <div ref={stageRef} className="explore-map__stage" aria-busy={showVeil}>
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
        {selectedFacility ? (
          <ExploreMapFacilityCard
            facility={selectedFacility}
            onClose={clearSelection}
          />
        ) : null}
        {searchLoading && revealed ? <ExploreMapSearchRing /> : null}
        {loadError ? (
          <p className="explore-map__load-error" role="alert">
            Apple Maps failed to load. Check your Maps token and allowed
            domains.
          </p>
        ) : null}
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
