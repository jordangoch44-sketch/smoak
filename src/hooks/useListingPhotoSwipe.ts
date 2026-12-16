"use client";

import { useEffect, type RefObject } from "react";
import { attachListingPhotoSwipe } from "@/lib/listing-photo-swipe";

/** Finger swipes on a marketplace photo strip, with a light settle bounce. */
export function useListingPhotoSwipe(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  resetKey: string,
  /** Bounce target. Pass the frame around the strip, not the strip itself. */
  motionRef?: RefObject<HTMLElement | null>
) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    return attachListingPhotoSwipe(el, motionRef?.current);
  }, [ref, active, resetKey, motionRef]);
}
