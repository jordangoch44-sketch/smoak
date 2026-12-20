/**
 * Apple MapKit JS helpers for Explore and the profile Location and travel preview.
 * Token: Apple Developer → Maps → MapKit JS → Create a Maps Token
 * (static domain-bound token). Set NEXT_PUBLIC_APPLE_MAPS_TOKEN.
 */

import { load, type MapKit } from "@apple/mapkit-loader";

export type AppleMapKit = MapKit;

let mapkitPromise: Promise<AppleMapKit> | null = null;
let appleMapsAuthFailed = false;
let appleMapsConsoleWatchInstalled = false;
const appleMapsAuthListeners = new Set<() => void>();

export function getAppleMapsToken(): string | undefined {
  const token =
    typeof process !== "undefined"
      ? process.env.NEXT_PUBLIC_APPLE_MAPS_TOKEN?.trim()
      : undefined;
  return token || undefined;
}

export function isAppleMapsConfigured(): boolean {
  return Boolean(getAppleMapsToken());
}

/** True after MapKit rejects the token (invalid, or over the daily limit). */
export function hasAppleMapsAuthFailed(): boolean {
  return appleMapsAuthFailed;
}

export function subscribeAppleMapsAuthFailed(listener: () => void): () => void {
  appleMapsAuthListeners.add(listener);
  return () => {
    appleMapsAuthListeners.delete(listener);
  };
}

function markAppleMapsAuthFailed() {
  if (appleMapsAuthFailed) return;
  appleMapsAuthFailed = true;
  appleMapsAuthListeners.forEach((listener) => listener());
}

function noteAppleMapsAuthMessage(text: string) {
  if (
    text.includes("authorization token is invalid") ||
    text.includes("daily usage limit has exceeded")
  ) {
    markAppleMapsAuthFailed();
  }
}

function watchAppleMapsAuth(mapkit: AppleMapKit) {
  /*
   * MapKit logs the rejection and dispatches it on an internal object, not
   * the public `mapkit` namespace, so the console line is the reliable signal.
   */
  if (!appleMapsConsoleWatchInstalled) {
    appleMapsConsoleWatchInstalled = true;
    const original = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      const text = args.map((part) => String(part)).join(" ");
      if (
        text.includes("authorization token is invalid") ||
        text.includes("daily usage limit has exceeded")
      ) {
        markAppleMapsAuthFailed();
        return;
      }
      original(...args);
    };
  }

  mapkit.addEventListener("error", (event: Event) => {
    const status =
      "status" in event && typeof event.status === "string" ? event.status : "";
    const message =
      "message" in event && typeof event.message === "string" ? event.message : "";
    if (status === "Unauthorized" || status === "Too Many Requests") {
      markAppleMapsAuthFailed();
    } else {
      noteAppleMapsAuthMessage(message);
    }
  });
}

/** Load MapKit once per page (map + annotations). */
export function loadAppleMapKit(): Promise<AppleMapKit> {
  const token = getAppleMapsToken();
  if (!token) {
    return Promise.reject(new Error("NEXT_PUBLIC_APPLE_MAPS_TOKEN is not set"));
  }
  if (!mapkitPromise) {
    mapkitPromise = load({
      language: "en-US",
      libraries: ["map", "annotations", "overlays", "services"],
    })
      .then((mapkit) => {
        watchAppleMapsAuth(mapkit);
        try {
          mapkit.init({
            authorizationCallback: (done) => {
              done(token);
            },
          });
        } catch {
          /* MapKit was already initialized by an earlier script tag. */
        }
        return mapkit;
      })
      .catch((error) => {
        mapkitPromise = null;
        throw error;
      });
  }
  return mapkitPromise;
}

export function regionForRadiusMiles(
  mapkit: AppleMapKit,
  center: { latitude: number; longitude: number },
  radiusMiles: number
) {
  const latDelta = Math.max(0.02, (radiusMiles * 2) / 69);
  const cos = Math.max(0.2, Math.cos((center.latitude * Math.PI) / 180));
  const lngDelta = latDelta / cos;
  return new mapkit.CoordinateRegion(
    new mapkit.Coordinate(center.latitude, center.longitude),
    new mapkit.CoordinateSpan(latDelta, lngDelta)
  );
}
