import type { CSSProperties } from "react";
import type { ProfilePhotoCropSettings } from "@/types/specialist-application";

export type SlideshowFrameMap = Record<string, ProfilePhotoCropSettings>;

const DEFAULT_FRAME: ProfilePhotoCropSettings = { x: 0, y: 0, zoom: 1 };

function isFrame(value: unknown): value is ProfilePhotoCropSettings {
  if (!value || typeof value !== "object") return false;
  const frame = value as ProfilePhotoCropSettings;
  return (
    typeof frame.x === "number" &&
    typeof frame.y === "number" &&
    typeof frame.zoom === "number"
  );
}

/** Strip cache-busting query params so frame keys match across saves. */
export function normalizeSlideshowImageKey(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return trimmed.split("?")[0]?.split("#")[0] ?? trimmed;
  }
}

export function parseSlideshowFrameMap(json: string): SlideshowFrameMap {
  const trimmed = json.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const next: SlideshowFrameMap = {};
    for (const [url, frame] of Object.entries(parsed)) {
      if (!url.trim() || !isFrame(frame)) continue;
      const key = normalizeSlideshowImageKey(url);
      if (!key) continue;
      next[key] = {
        x: frame.x,
        y: frame.y,
        zoom: Math.min(3, Math.max(1, frame.zoom)),
        ...(typeof frame.areaX === "number" ? { areaX: frame.areaX } : {}),
        ...(typeof frame.areaY === "number" ? { areaY: frame.areaY } : {}),
        ...(typeof frame.areaWidth === "number"
          ? { areaWidth: frame.areaWidth }
          : {}),
        ...(typeof frame.areaHeight === "number"
          ? { areaHeight: frame.areaHeight }
          : {}),
      };
    }
    return next;
  } catch {
    return {};
  }
}

export function serializeSlideshowFrameMap(map: SlideshowFrameMap): string {
  const entries = Object.entries(map).filter(([url]) => url.trim());
  if (entries.length === 0) return "";
  return JSON.stringify(
    Object.fromEntries(
      entries.map(([url, frame]) => [normalizeSlideshowImageKey(url), frame])
    )
  );
}

export function pruneSlideshowFrameMap(
  map: SlideshowFrameMap,
  activeUrls: string[]
): SlideshowFrameMap {
  const active = new Set(
    activeUrls.map((url) => normalizeSlideshowImageKey(url)).filter(Boolean)
  );
  const next: SlideshowFrameMap = {};
  for (const [url, frame] of Object.entries(map)) {
    const key = normalizeSlideshowImageKey(url);
    if (active.has(key)) next[key] = frame;
  }
  return next;
}

/**
 * Same box as `.profile-hero__stage`. Width/height is the crop window so the
 * frame matches the slideshow, not a taller portrait.
 */
export function fallbackSlideshowCoverAspect(
  viewportWidth: number,
  viewportHeight: number
): number {
  const width = Math.max(1, viewportWidth);
  let ratio = 0.48;
  let cap = 420;
  let min = 300;
  if (width >= 1024) {
    ratio = 0.56;
    cap = 560;
    min = 360;
  } else if (width >= 640) {
    ratio = 0.5;
    cap = 480;
    min = 360;
  }
  const height = Math.min(
    520,
    Math.max(min, Math.min(viewportHeight * ratio, cap))
  );
  return width / height;
}

/** Visible header slideshow, measured from the page when it is on screen. */
export function measureSlideshowCoverAspect(): number {
  if (typeof document !== "undefined") {
    const stage = document.querySelector(".profile-hero__stage");
    if (stage instanceof HTMLElement) {
      const { width, height } = stage.getBoundingClientRect();
      if (width >= 80 && height >= 80) return width / height;
    }
  }
  if (typeof window === "undefined") return fallbackSlideshowCoverAspect(390, 844);
  return fallbackSlideshowCoverAspect(window.innerWidth, window.innerHeight);
}

export function resolveSlideshowFrame(
  map: SlideshowFrameMap,
  url: string
): ProfilePhotoCropSettings {
  const trimmed = url.trim();
  if (!trimmed) return DEFAULT_FRAME;
  if (map[trimmed]) return map[trimmed];
  const normalized = normalizeSlideshowImageKey(trimmed);
  if (map[normalized]) return map[normalized];
  for (const [key, frame] of Object.entries(map)) {
    if (normalizeSlideshowImageKey(key) === normalized) return frame;
  }
  return DEFAULT_FRAME;
}

function hasArea(
  frame: ProfilePhotoCropSettings
): frame is ProfilePhotoCropSettings & {
  areaX: number;
  areaY: number;
  areaWidth: number;
  areaHeight: number;
} {
  return (
    typeof frame.areaX === "number" &&
    typeof frame.areaY === "number" &&
    typeof frame.areaWidth === "number" &&
    typeof frame.areaHeight === "number" &&
    frame.areaWidth > 1 &&
    frame.areaHeight > 1 &&
    frame.areaWidth <= 100 &&
    frame.areaHeight <= 100
  );
}

/**
 * A saved slideshow window on the original photo.
 * A full-image placeholder (the baked file is the whole frame) is not a view.
 */
export function slideshowFrameIsView(
  frame: ProfilePhotoCropSettings | undefined
): frame is ProfilePhotoCropSettings & {
  areaX: number;
  areaY: number;
  areaWidth: number;
  areaHeight: number;
} {
  if (!frame || !hasArea(frame)) return false;
  const coversOriginal =
    frame.areaWidth >= 99.5 &&
    frame.areaHeight >= 99.5 &&
    frame.areaX <= 0.5 &&
    frame.areaY <= 0.5;
  return !coversOriginal;
}

/** Percent window to restore in the cropper. Null when the photo has no saved view. */
export function slideshowFrameViewArea(
  frame: ProfilePhotoCropSettings | undefined
): { x: number; y: number; width: number; height: number } | null {
  if (!slideshowFrameIsView(frame)) return null;
  return {
    x: frame.areaX,
    y: frame.areaY,
    width: frame.areaWidth,
    height: frame.areaHeight,
  };
}

/**
 * Map a saved window onto the hero so that rectangle fills the banner.
 * The file stays the original photo. A missing or full-image frame keeps cover.
 */
export function slideshowFrameToImageStyle(
  frame: ProfilePhotoCropSettings | undefined
): CSSProperties {
  if (slideshowFrameIsView(frame)) {
    const areaX = Math.min(100, Math.max(0, frame.areaX));
    const areaY = Math.min(100, Math.max(0, frame.areaY));
    const areaWidth = Math.min(100, Math.max(1, frame.areaWidth));
    const areaHeight = Math.min(100, Math.max(1, frame.areaHeight));
    return {
      position: "absolute",
      width: `${(100 / areaWidth) * 100}%`,
      height: `${(100 / areaHeight) * 100}%`,
      left: `${(-areaX / areaWidth) * 100}%`,
      top: `${(-areaY / areaHeight) * 100}%`,
      right: "auto",
      bottom: "auto",
      maxWidth: "none",
      maxHeight: "none",
      objectFit: "fill",
    };
  }

  if (frame && hasArea(frame)) {
    const focalX = Math.min(100, Math.max(0, frame.areaX + frame.areaWidth / 2));
    const focalY = Math.min(100, Math.max(0, frame.areaY + frame.areaHeight / 2));
    return {
      objectFit: "cover",
      objectPosition: `${focalX}% ${focalY}%`,
    };
  }

  return { objectFit: "cover", objectPosition: "50% 18%" };
}

export function parseGallerySlideshowFrames(
  value: unknown
): SlideshowFrameMap | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const next: SlideshowFrameMap = {};
  for (const [url, frame] of Object.entries(value)) {
    if (!isFrame(frame)) continue;
    const key = normalizeSlideshowImageKey(url);
    if (!key) continue;
    next[key] = frame;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}
