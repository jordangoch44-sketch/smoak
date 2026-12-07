"use client";

import { useEffect, type RefObject } from "react";
import { attachListingPhotoSwipe } from "@/lib/listing-photo-swipe";

/** Finger swipes on a marketplace photo strip, with a light settle bounce. */
export function useListingPhotoSwipe(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  resetKey: string
) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    return attachListingPhotoSwipe(el);
  }, [ref, active, resetKey]);
}
