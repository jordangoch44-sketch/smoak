"use client";

import { useCallback, useRef, type MouseEvent, type PointerEvent } from "react";
import { isModifiedNavActivation } from "@/lib/mobile-bottom-nav-transition";

/** Finger travel that still counts as a tap. Scrolls over large tiles exceed this. */
export const TAP_SLOP_PX = 12;
/** Gallery strip / cover-sized media — a short sheet scroll stays inside the tile. */
export const MEDIA_TAP_SLOP_PX = 22;

function movedPastSlop(
  origin: { x: number; y: number } | null,
  event: { clientX: number; clientY: number },
  slopPx: number
): boolean {
  if (!origin) return false;
  return Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > slopPx;
}

const TRAILING_CLICK_GUARD_MS = 400;

/**
 * Touch commits on pointerup, then the control often unmounts before the
 * compatibility click. iOS retargets that click at whatever is now under the
 * finger — Sign out, when a sheet's close control sat on top of it.
 * Catch the click on document so it cannot land on the page underneath.
 */
export function swallowTrailingClick(onSwallow?: () => void) {
  const block = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    onSwallow?.();
  };
  document.addEventListener("click", block, { capture: true, once: true });
  window.setTimeout(() => {
    document.removeEventListener("click", block, true);
  }, TRAILING_CLICK_GUARD_MS);
}

/**
 * Buttons / overlay openers: touch commits on pointerup so a busy main thread
 * cannot drop the later click. Mouse still uses click so drag-off cancels.
 * Touch that travels past slop is treated as a scroll, not a tap.
 */
export function useFastActivate(
  activate: () => void,
  options?: { stopPropagation?: boolean; slopPx?: number }
): {
  onPointerDown: (event: PointerEvent<Element>) => void;
  onPointerCancel: () => void;
  onPointerUp: (event: PointerEvent<Element>) => void;
  onClick: (event: MouseEvent<Element>) => void;
} {
  const activateRef = useRef(activate);
  activateRef.current = activate;
  const openedByPointerRef = useRef(false);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const stopPropagation = Boolean(options?.stopPropagation);
  const slopPx = options?.slopPx ?? TAP_SLOP_PX;

  const onPointerDown = useCallback((event: PointerEvent<Element>) => {
    if (stopPropagation) event.stopPropagation();
    if (event.button !== 0) return;
    originRef.current = { x: event.clientX, y: event.clientY };
  }, [stopPropagation]);

  const onPointerCancel = useCallback(() => {
    originRef.current = null;
  }, []);

  const onPointerUp = useCallback((event: PointerEvent<Element>) => {
    if (stopPropagation) event.stopPropagation();
    if (event.pointerType === "mouse") return;
    if (isModifiedNavActivation(event)) return;
    const origin = originRef.current;
    originRef.current = null;
    /* A pointerup that started on a different control is not this button's tap. */
    if (!origin) return;
    /* Swallow the trailing click whether this was a tap or a scroll. */
    openedByPointerRef.current = true;
    swallowTrailingClick(() => {
      openedByPointerRef.current = false;
    });
    if (movedPastSlop(origin, event, slopPx)) return;
    activateRef.current();
  }, [slopPx, stopPropagation]);

  const onClick = useCallback((event: MouseEvent<Element>) => {
    if (stopPropagation) event.stopPropagation();
    if (openedByPointerRef.current) {
      event.preventDefault();
      openedByPointerRef.current = false;
      return;
    }
    activateRef.current();
  }, [stopPropagation]);

  return { onPointerDown, onPointerCancel, onPointerUp, onClick };
}

/**
 * Overlay / drawer backdrops: ignore the leftover click from the opener’s
 * pointerup so the new layer does not immediately dismiss itself.
 * Touch dismisses on pointerup; mouse keeps click so drag-off can cancel.
 */
export function useOwnPointerDismiss(dismiss: () => void): {
  onPointerDown: (event: PointerEvent<Element>) => void;
  onPointerUp: (event: PointerEvent<Element>) => void;
  onClick: () => void;
} {
  const armedRef = useRef(false);
  const openedByPointerRef = useRef(false);
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  const onPointerDown = useCallback((event: PointerEvent<Element>) => {
    if (event.button !== 0) return;
    armedRef.current = true;
  }, []);

  const onPointerUp = useCallback((event: PointerEvent<Element>) => {
    if (event.pointerType === "mouse") return;
    if (!armedRef.current) return;
    armedRef.current = false;
    openedByPointerRef.current = true;
    swallowTrailingClick(() => {
      openedByPointerRef.current = false;
    });
    dismissRef.current();
  }, []);

  const onClick = useCallback(() => {
    if (openedByPointerRef.current) {
      openedByPointerRef.current = false;
      return;
    }
    if (!armedRef.current) return;
    armedRef.current = false;
    dismissRef.current();
  }, []);

  return { onPointerDown, onPointerUp, onClick };
}
