"use client";

import { useId, useLayoutEffect, useRef } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  type Transition,
} from "framer-motion";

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
 * Motion uses a FLIP transform from the previous selected box to the new
 * one. Shared layoutId projection snaps inside transformed sheets (the
 * explore filters drawer), so the previous box is stored per group id and
 * inverted onto the newly mounted pill.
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

type PillBox = {
  left: number;
  top: number;
  width: number;
  height: number;
  at: number;
};

type GlideMemory = {
  box: PillBox;
  from: PillBox | null;
  animating: boolean;
};

const memoryByGroup = new Map<string, GlideMemory>();
const FLIP_HANDOFF_MS = 400;
const BOX_EPSILON = 0.5;

function readBox(node: HTMLElement): PillBox {
  const rect = node.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    at: performance.now(),
  };
}

function hostBox(pill: HTMLElement): PillBox {
  const host = pill.parentElement;
  return readBox(host ?? pill);
}

function stamp(box: PillBox): PillBox {
  return { ...box, at: performance.now() };
}

function boxesDiffer(a: PillBox, b: PillBox): boolean {
  return (
    Math.abs(a.left - b.left) > BOX_EPSILON ||
    Math.abs(a.top - b.top) > BOX_EPSILON ||
    Math.abs(a.width - b.width) > BOX_EPSILON ||
    Math.abs(a.height - b.height) > BOX_EPSILON
  );
}

function usable(box: PillBox | null | undefined): box is PillBox {
  return Boolean(box && box.width > 0 && box.height > 0);
}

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
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const ref = useRef<HTMLSpanElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scaleX = useMotionValue(1);
  const scaleY = useMotionValue(1);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;

    const next = hostBox(node);
    const memory = memoryByGroup.get(groupId);
    const reduce = reduceMotionRef.current === true;
    const recent =
      memory != null && next.at - memory.box.at <= FLIP_HANDOFF_MS;

    let from: PillBox | null = null;
    if (!reduce && recent && usable(next) && memory) {
      if (usable(memory.box) && boxesDiffer(memory.box, next)) {
        from = memory.box;
      } else if (
        memory.animating &&
        usable(memory.from) &&
        boxesDiffer(memory.from, next)
      ) {
        from = memory.from;
      }
    }

    const reset = () => {
      x.set(0);
      y.set(0);
      scaleX.set(1);
      scaleY.set(1);
    };

    const rememberSettled = (box: PillBox) => {
      if (!usable(box)) return;
      memoryByGroup.set(groupId, {
        box: stamp(box),
        from: null,
        animating: false,
      });
    };

    if (from) {
      memoryByGroup.set(groupId, {
        box: next,
        from,
        animating: true,
      });
      x.set(from.left - next.left);
      y.set(from.top - next.top);
      scaleX.set(from.width / next.width);
      scaleY.set(from.height / next.height);

      let remaining = 4;
      let finished = false;
      const controls = [x, y, scaleX, scaleY].map((value) =>
        animate(value, value === scaleX || value === scaleY ? 1 : 0, {
          ...GLIDE_PILL_SPRING,
          onComplete: () => {
            remaining -= 1;
            if (remaining > 0 || finished) return;
            finished = true;
            rememberSettled(hostBox(node));
          },
        })
      );

      return () => {
        controls.forEach((control) => control.stop());
        if (!finished) {
          memoryByGroup.set(groupId, {
            box: stamp(from),
            from: stamp(from),
            animating: true,
          });
        } else {
          rememberSettled(hostBox(node));
        }
        reset();
      };
    }

    reset();
    rememberSettled(next);
    return () => {
      rememberSettled(hostBox(node));
    };
  }, [groupId, scaleX, scaleY, x, y]);

  return (
    <motion.span
      ref={ref}
      aria-hidden="true"
      className={className}
      style={{
        x,
        y,
        scaleX,
        scaleY,
        transformOrigin: "0 0",
      }}
    />
  );
}
