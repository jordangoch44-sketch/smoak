"use client";

import { useEffect, useRef, type RefObject } from "react";
import { attachListingPhotoSwipe } from "@/lib/listing-photo-swipe";

/** Finger swipes on a marketplace photo strip, with a light settle bounce. */
export function useListingPhotoSwipe(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  resetKey: string,
  /**
   * Portrait cards: the clipping frame. Photos then move by transform and
   * `onIndex` tracks the dot. Omit this on a real scroller (map card).
   */
  motionRef?: RefObject<HTMLElement | null>,
  onIndex?: (index: number) => void
) {
  const onIndexRef = useRef(onIndex);
  onIndexRef.current = onIndex;

  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const viewport = motionRef?.current ?? null;
    if (onIndex && !viewport) return;
    return attachListingPhotoSwipe(
      el,
      viewport,
      onIndex
        ? (index) => {
            onIndexRef.current?.(index);
          }
        : undefined
    );
  }, [ref, active, resetKey, motionRef, onIndex]);
}
