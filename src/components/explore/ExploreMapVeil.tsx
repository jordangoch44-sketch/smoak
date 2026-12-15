"use client";

import { useEffect, useRef, useState } from "react";
import { MapSnapLoader } from "@/components/ui/MapSnapLoader";
import {
  hasAppleMapsAuthFailed,
  loadAppleMapKit,
  subscribeAppleMapsAuthFailed,
  type AppleMapKit,
} from "@/lib/apple-maps";
import { cn } from "@/lib/utils";

/** Wide enough to show the coast, downtown, and inland San Diego. */
const SAN_DIEGO_WIDE = { latitude: 32.85, longitude: -117.15 };
const LOOK_MS = 1800;
const TILE_ZOOM = 10;

type MapKitMap = InstanceType<AppleMapKit["Map"]>;

function wideSanDiegoSpan(width: number, height: number) {
  const latRad = (SAN_DIEGO_WIDE.latitude * Math.PI) / 180;
  const metersPerPixel = 155;
  const latitudeDelta = Math.min(
    1.05,
    Math.max(0.58, (metersPerPixel * Math.max(height, 320)) / 111320)
  );
  const longitudeDelta = Math.min(
    0.95,
    Math.max(
      0.45,
      (metersPerPixel * Math.max(width, 280)) / (111320 * Math.cos(latRad))
    )
  );
  return { latitudeDelta, longitudeDelta };
}

function applyWideSanDiego(mapkit: AppleMapKit, map: MapKitMap, host: HTMLElement) {
  const span = wideSanDiegoSpan(host.clientWidth, host.clientHeight);
  map.region = new mapkit.CoordinateRegion(
    new mapkit.Coordinate(SAN_DIEGO_WIDE.latitude, SAN_DIEGO_WIDE.longitude),
    new mapkit.CoordinateSpan(span.latitudeDelta, span.longitudeDelta)
  );
}

function worldPixel(latitude: number, longitude: number, zoom: number) {
  const scale = 2 ** zoom * 256;
  const x = ((longitude + 180) / 360) * scale;
  const sine = Math.sin((latitude * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function loadStreetTile(zoom: number, x: number, y: number) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${y}/${x}`;
  });
}

/** Detailed wide San Diego streets when Apple rejects the token. */
function WideSanDiegoStreets({ onReady }: { onReady: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    const paint = async () => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW < 2 || cssH < 2) {
        window.requestAnimationFrame(() => {
          if (!cancelled) void paint();
        });
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#1c1c1e";
      ctx.fillRect(0, 0, cssW, cssH);

      const center = worldPixel(
        SAN_DIEGO_WIDE.latitude,
        SAN_DIEGO_WIDE.longitude,
        TILE_ZOOM
      );
      const originX = center.x - cssW / 2;
      const originY = center.y - cssH / 2;
      const x0 = Math.floor(originX / 256);
      const y0 = Math.floor(originY / 256);
      const x1 = Math.floor((originX + cssW) / 256);
      const y1 = Math.floor((originY + cssH) / 256);
      const tiles = await Promise.all(
        Array.from({ length: (x1 - x0 + 1) * (y1 - y0 + 1) }, (_, index) => {
          const span = x1 - x0 + 1;
          const x = x0 + (index % span);
          const y = y0 + Math.floor(index / span);
          return loadStreetTile(TILE_ZOOM, x, y).then((image) =>
            image ? { image, x, y } : null
          );
        })
      );
      if (cancelled) return;

      ctx.filter =
        "invert(1) hue-rotate(180deg) brightness(0.92) contrast(0.95) saturate(0.42)";
      for (const tile of tiles) {
        if (!tile) continue;
        ctx.drawImage(
          tile.image,
          tile.x * 256 - originX,
          tile.y * 256 - originY,
          256,
          256
        );
      }
      ctx.filter = "none";
      onReadyRef.current();
    };

    void paint();
    return () => {
      cancelled = true;
    };
  }, []);

  return <canvas ref={canvasRef} className="map-snap-loader__basemap" aria-hidden />;
}

/** Dark Apple Maps, held on a wide San Diego frame while the wave plays. */
function SnapAppleBasemap() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    let map: MapKitMap | null = null;

    void loadAppleMapKit()
      .then((mapkit) => {
        if (cancelled || !host.isConnected) return;
        const span = wideSanDiegoSpan(host.clientWidth, host.clientHeight);
        map = new mapkit.Map(host, {
          region: new mapkit.CoordinateRegion(
            new mapkit.Coordinate(SAN_DIEGO_WIDE.latitude, SAN_DIEGO_WIDE.longitude),
            new mapkit.CoordinateSpan(span.latitudeDelta, span.longitudeDelta)
          ),
          colorScheme: mapkit.ColorScheme.Dark,
          isScrollEnabled: false,
          isZoomEnabled: false,
          isRotationEnabled: false,
          showsZoomControl: false,
          showsMapTypeControl: false,
          showsUserLocationControl: false,
          showsCompass: mapkit.FeatureVisibility.Hidden,
          showsScale: mapkit.FeatureVisibility.Hidden,
          showsPointsOfInterest: true,
        });
        const fitted = map;
        window.requestAnimationFrame(() => {
          if (cancelled) return;
          applyWideSanDiego(mapkit, fitted, host);
        });
      })
      .catch(() => {
        /* Street tiles stay up when Apple rejects the token. */
      });

    return () => {
      cancelled = true;
      map?.destroy();
    };
  }, []);

  return <div ref={hostRef} className="map-snap-loader__basemap map-snap-loader__basemap--apple" />;
}

/** Map-area loader. Stays off once this session's map has already come online. */
export function ExploreMapVeil({ show }: { show: boolean }) {
  const [appleFailed, setAppleFailed] = useState(hasAppleMapsAuthFailed);
  const [basemapReady, setBasemapReady] = useState(false);
  const [released, setReleased] = useState(!show);

  useEffect(() => subscribeAppleMapsAuthFailed(() => setAppleFailed(true)), []);

  useEffect(() => {
    if (show) {
      setReleased(false);
      return;
    }
    const started = performance.now();
    let timer = 0;
    const check = () => {
      const elapsed = performance.now() - started;
      if ((basemapReady && elapsed > LOOK_MS) || elapsed > 3400) {
        setReleased(true);
        return;
      }
      timer = window.setTimeout(check, 120);
    };
    check();
    return () => window.clearTimeout(timer);
  }, [show, basemapReady]);

  const visible = show || !released;

  return (
    <div
      className={cn("map-snap-loader", !visible && "map-snap-loader--dismissed")}
      aria-hidden
    >
      <WideSanDiegoStreets onReady={() => setBasemapReady(true)} />
      {visible && !appleFailed ? <SnapAppleBasemap /> : null}
      <MapSnapLoader active={visible} />
    </div>
  );
}
