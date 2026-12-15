"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const BASEMAP_SETTLE_MS = 280;
const PIN_PAINT_CAP_MS = 900;

/** Session cache: a map that already came online should not replay the loader. */
let exploreMapWarm = false;

export function clearExploreMapWarm() {
  exploreMapWarm = false;
}

/**
 * Hold the map veil until the basemap has painted the current frame and the
 * specialist pins for that same result set are in the DOM. Once the map is
 * online, later pans do not bring the veil back.
 */
export function useExploreMapOnline({
  pinSignature,
  frameToken,
  hold,
}: {
  pinSignature: string;
  frameToken: string;
  hold: boolean;
}) {
  const frameTokenRef = useRef(frameToken);
  frameTokenRef.current = frameToken;
  const [paintedFrame, setPaintedFrame] = useState<string | null>(null);
  const [placedSignature, setPlacedSignature] = useState<string | null>(null);
  const [online, setOnline] = useState(() => exploreMapWarm);
  const [failed, setFailed] = useState(false);

  const noteBasemapSettled = useCallback(() => {
    const token = frameTokenRef.current;
    window.setTimeout(() => {
      setPaintedFrame(token);
    }, BASEMAP_SETTLE_MS);
  }, []);

  const markPinsPlaced = useCallback((signature: string) => {
    setPlacedSignature(signature);
  }, []);

  const markFailed = useCallback(() => {
    setFailed(true);
  }, []);

  const reset = useCallback(() => {
    setFailed(false);
    setOnline(exploreMapWarm);
    if (exploreMapWarm) return;
    setPaintedFrame(null);
    setPlacedSignature(null);
  }, []);

  useEffect(() => {
    if (online) exploreMapWarm = true;
  }, [online]);

  useEffect(() => {
    if (online || failed || hold) return;
    if (paintedFrame !== frameToken) return;
    if (placedSignature !== pinSignature) return;
    setOnline(true);
  }, [
    online,
    failed,
    hold,
    paintedFrame,
    frameToken,
    placedSignature,
    pinSignature,
  ]);

  return {
    showVeil: !online && !failed,
    revealed: online || failed,
    noteBasemapSettled,
    markPinsPlaced,
    markFailed,
    reset,
  };
}

/** Wait until pin photos have decoded, or a short cap, so they fade in with the map. */
export function whenMapPinsPainted(root: ParentNode | null): Promise<void> {
  return new Promise((resolve) => {
    const cap = window.setTimeout(resolve, PIN_PAINT_CAP_MS);
    const finish = () => {
      window.clearTimeout(cap);
      resolve();
    };

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (!root) {
          finish();
          return;
        }
        const pending = [...root.querySelectorAll("img")].filter(
          (node): node is HTMLImageElement =>
            node instanceof HTMLImageElement && !node.complete
        );
        if (pending.length === 0) {
          finish();
          return;
        }
        let left = pending.length;
        const one = () => {
          left -= 1;
          if (left <= 0) finish();
        };
        for (const img of pending) {
          img.addEventListener("load", one, { once: true });
          img.addEventListener("error", one, { once: true });
        }
      });
    });
  });
}
