"use client";

import { useId } from "react";
import { motion, useReducedMotion, type Transition } from "framer-motion";

/**
 * Shared "pill glide" selection indicator.
 *
 * Render <GlidePill> inside the currently selected item of a segmented
 * control / tab row / filter row, with the item positioned (relative) and
 * the pill absolutely filling it via CSS. When selection moves, the pill
 * glides — slides and resizes with a spring — to the newly selected item
 * instead of snapping. Items in one row share one group id from
 * useGlidePillId(); each row on a page needs its own id.
 *
 * The pill is purely visual: it carries the selected item's background
 * (via the caller's CSS class) while the item keeps its text color and
 * semantics. With prefers-reduced-motion the pill snaps instantly.
 */
const GLIDE_PILL_SPRING: Transition = {
  type: "spring",
  stiffness: 550,
  damping: 42,
  mass: 0.9,
};

/** Unique layout group id for one pill-glide row. Call once per row. */
export function useGlidePillId(): string {
  const id = useId();
  return `glide-pill-${id.replace(/[^a-zA-Z0-9]/g, "")}`;
}

export function GlidePill({
  groupId,
  className,
}: {
  groupId: string;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      layoutId={groupId}
      className={className}
      transition={reduceMotion ? { duration: 0 } : GLIDE_PILL_SPRING}
    />
  );
}
