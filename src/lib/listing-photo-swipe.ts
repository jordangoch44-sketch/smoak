/**
 * Marketplace card photos (the strip with the dots).
 * A short flick changes the picture. The settle is a light spring so the
 * photo overshoots a little and comes back, including at the first and last.
 */

const AXIS_LOCK_PX = 6;
/** How far a flick's speed is projected, in ms. */
const FLICK_LOOKAHEAD_MS = 150;
/** Scroll speed cap (px/s) so a hard flick still lands on the next photo. */
const MAX_RELEASE_SPEED = 720;

/** Underdamped: about a 16% overshoot, then a short settle. */
const WN = 15;
const ZETA = 0.5;

export function nextListingPhotoIndex({
  startIndex,
  count,
  dx,
  velocity,
  width,
}: {
  startIndex: number;
  count: number;
  /** Finger travel. Negative means the finger moved left, toward the next photo. */
  dx: number;
  /** Finger speed in px/ms over the end of the gesture. */
  velocity: number;
  width: number;
}): number {
  if (count <= 1) return 0;
  const maxIndex = count - 1;
  const start = Math.max(0, Math.min(maxIndex, startIndex));
  const projected = dx + velocity * FLICK_LOOKAHEAD_MS;
  const threshold = Math.min(22, Math.max(width, 1) * 0.14);
  let next = start;
  if (projected <= -threshold) next = start + 1;
  else if (projected >= threshold) next = start - 1;
  if (next < 0) return 0;
  if (next > maxIndex) return maxIndex;
  return next;
}

/** Pulling past the first or last photo moves a fraction of the extra distance. */
export function rubberBandScroll(raw: number, max: number): number {
  const limit = Math.max(0, max);
  if (raw < 0) return raw * 0.38;
  if (raw > limit) return limit + (raw - limit) * 0.38;
  return raw;
}

export type ListingPhotoSpring = {
  x: number;
  v: number;
  target: number;
};

export function stepListingPhotoSpring(
  spring: ListingPhotoSpring,
  dt: number
): { x: number; v: number; settled: boolean } {
  const step = Math.min(Math.max(dt, 0), 0.05);
  const wd = WN * Math.sqrt(1 - ZETA * ZETA);
  const decay = Math.exp(-ZETA * WN * step);
  const cos = Math.cos(wd * step);
  const sin = Math.sin(wd * step);
  const x0 = spring.x - spring.target;
  const v0 = spring.v;
  const envelope = decay * (x0 * cos + ((v0 + ZETA * WN * x0) / wd) * sin);
  const x = spring.target + envelope;
  const v =
    -ZETA * WN * envelope +
    decay * (-x0 * wd * sin + (v0 + ZETA * WN * x0) * cos);
  const settled = Math.abs(x - spring.target) < 0.45 && Math.abs(v) < 10;
  return {
    x: settled ? spring.target : x,
    v: settled ? 0 : v,
    settled,
  };
}

type Sample = { x: number; t: number };

type Drag = {
  startX: number;
  startY: number;
  origin: number;
  startIndex: number;
  axis: "x" | "y" | null;
  points: Sample[];
  pointerId: number | null;
};

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function fingerVelocity(points: Sample[], dx: number, startT: number): number {
  const last = points[points.length - 1];
  if (!last) return 0;
  const cutoff = last.t - 90;
  let first = points[0];
  for (const point of points) {
    if (point.t >= cutoff) {
      first = point;
      break;
    }
  }
  if (!first) return dx / Math.max(last.t - startT, 16);
  return (last.x - first.x) / Math.max(last.t - first.t, 8);
}

/**
 * Touch (and mouse) driver for a photo strip.
 *
 * Map cards keep a horizontal scroller so a trackpad still snaps. Portrait
 * cards pass `onIndex` and use the frame only as a clip: the photos move by
 * transform. A scrollport under the dots, or a transform / will-change on
 * that scroller or its frame, paints the photos over the dots and flashes
 * them for the whole swipe.
 */
export function attachListingPhotoSwipe(
  el: HTMLElement,
  motionEl?: HTMLElement | null,
  onIndex?: (index: number) => void
): () => void {
  const trackMode = Boolean(onIndex && motionEl && motionEl !== el);
  const motion = !trackMode && motionEl && motionEl !== el ? motionEl : el;
  const viewport = trackMode ? motionEl! : el;
  const listenEl = trackMode ? viewport : el;
  let visual = trackMode ? 0 : el.scrollLeft;
  let drag: Drag | null = null;
  let spring: ListingPhotoSpring | null = null;
  let raf = 0;
  let lastFrame = 0;
  let published = 0;
  let wheelDelta = 0;
  let wheelTimer = 0;

  const metrics = () => {
    const width = (trackMode ? viewport.clientWidth : el.clientWidth) || 1;
    const count = el.children.length;
    const max = Math.max(0, (count - 1) * width);
    return { width, count, max };
  };

  const publish = (x: number) => {
    if (!onIndex) return;
    const { width, count, max } = metrics();
    const index = Math.max(
      0,
      Math.min(count - 1, Math.round(Math.max(0, Math.min(max, x)) / width))
    );
    if (index === published) return;
    published = index;
    onIndex(index);
  };

  const apply = (x: number) => {
    visual = x;
    if (trackMode) {
      el.style.transform = Math.abs(x) < 0.4 ? "" : `translate3d(${-x}px, 0, 0)`;
      publish(x);
      return;
    }
    const { max } = metrics();
    const clamped = Math.max(0, Math.min(max, x));
    el.scrollLeft = clamped;
    const over = x - clamped;
    motion.style.transform =
      Math.abs(over) < 0.4 ? "" : `translate3d(${-over}px, 0, 0)`;
  };

  const finishMotion = () => {
    if (!trackMode) {
      el.style.scrollSnapType = "";
      motion.style.transform = "";
      motion.style.willChange = "";
    }
    lastFrame = 0;
  };

  const stopSpring = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    spring = null;
    lastFrame = 0;
  };

  const tick = (now: number) => {
    raf = 0;
    const current = spring;
    if (!current) {
      finishMotion();
      return;
    }
    const dt = lastFrame ? (now - lastFrame) / 1000 : 1 / 60;
    lastFrame = now;
    const next = stepListingPhotoSpring(current, dt);
    if (next.settled) {
      spring = null;
      apply(current.target);
      finishMotion();
      return;
    }
    spring = { x: next.x, v: next.v, target: current.target };
    apply(next.x);
    raf = requestAnimationFrame(tick);
  };

  const startSpring = (target: number, speed: number) => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (!trackMode) {
      el.style.scrollSnapType = "none";
      motion.style.willChange = "transform";
    }
    if (prefersReducedMotion() || Math.abs(visual - target) < 0.5) {
      spring = null;
      apply(target);
      finishMotion();
      return;
    }
    const capped = Math.max(-MAX_RELEASE_SPEED, Math.min(MAX_RELEASE_SPEED, speed));
    spring = { x: visual, v: capped, target };
    lastFrame = 0;
    raf = requestAnimationFrame(tick);
  };

  const begin = (x: number, y: number, pointerId: number | null) => {
    stopSpring();
    if (!trackMode && !motion.style.transform) visual = el.scrollLeft;
    const { width, count } = metrics();
    const startIndex = Math.max(
      0,
      Math.min(count - 1, Math.round(visual / width))
    );
    drag = {
      startX: x,
      startY: y,
      origin: visual,
      startIndex,
      axis: null,
      points: [{ x, t: performance.now() }],
      pointerId,
    };
  };

  const moveTo = (x: number, y: number) => {
    const current = drag;
    if (!current) return false;
    const dx = x - current.startX;
    const dy = y - current.startY;
    const now = performance.now();
    current.points.push({ x, t: now });
    if (current.points.length > 8) current.points.shift();
    if (!current.axis) {
      if (Math.hypot(dx, dy) < AXIS_LOCK_PX) return false;
      current.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (current.axis === "x" && !trackMode) {
        el.style.scrollSnapType = "none";
        motion.style.willChange = "transform";
      }
    }
    if (current.axis !== "x") return false;
    const { max } = metrics();
    apply(rubberBandScroll(current.origin - dx, max));
    return true;
  };

  const end = (x: number) => {
    const current = drag;
    if (!current) return;
    drag = null;
    if (current.axis !== "x") return;
    const dx = x - current.startX;
    const { width, count } = metrics();
    const startedAt = current.points[0]?.t ?? performance.now();
    const velocity = fingerVelocity(current.points, dx, startedAt);
    const next = nextListingPhotoIndex({
      startIndex: current.startIndex,
      count,
      dx,
      velocity,
      width,
    });
    // Finger speed is px/ms. The spring's speed is px/s, and scroll grows when the finger moves left.
    startSpring(next * width, -velocity * 1000);
  };

  const onTouchStart = (event: TouchEvent) => {
    if (drag) return;
    const touch = event.touches[0];
    if (!touch || event.touches.length !== 1) return;
    begin(touch.clientX, touch.clientY, null);
  };

  const onTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!touch) return;
    const claimed = moveTo(touch.clientX, touch.clientY);
    if (!claimed) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
  };

  const onTouchEnd = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (!touch) return;
    end(touch.clientX);
  };

  const onWheel = (event: WheelEvent) => {
    if (!trackMode || event.ctrlKey) return;
    if (Math.abs(event.deltaX) < Math.abs(event.deltaY) || Math.abs(event.deltaX) < 0.5) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    wheelDelta += event.deltaX;
    window.clearTimeout(wheelTimer);
    wheelTimer = window.setTimeout(() => {
      const delta = wheelDelta;
      wheelDelta = 0;
      if (drag || Math.abs(delta) < 16) return;
      const { width, count } = metrics();
      const start = Math.max(0, Math.min(count - 1, Math.round(visual / width)));
      const next = Math.max(0, Math.min(count - 1, start + (delta > 0 ? 1 : -1)));
      if (next === start) return;
      startSpring(next * width, delta > 0 ? 680 : -680);
    }, 40);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || drag) return;
    begin(event.clientX, event.clientY, event.pointerId);
    try {
      listenEl.setPointerCapture(event.pointerId);
    } catch {
      /* pointer already gone */
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (moveTo(event.clientX, event.clientY)) event.preventDefault();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    end(event.clientX);
    try {
      listenEl.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
  };

  listenEl.addEventListener("touchstart", onTouchStart, { passive: true });
  listenEl.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });
  listenEl.addEventListener("touchend", onTouchEnd);
  listenEl.addEventListener("touchcancel", onTouchEnd);
  listenEl.addEventListener("pointerdown", onPointerDown);
  listenEl.addEventListener("pointermove", onPointerMove);
  listenEl.addEventListener("pointerup", onPointerUp);
  listenEl.addEventListener("pointercancel", onPointerUp);
  if (trackMode) {
    listenEl.addEventListener("wheel", onWheel, { passive: false });
  }

  return () => {
    stopSpring();
    drag = null;
    window.clearTimeout(wheelTimer);
    if (trackMode) el.style.transform = "";
    else finishMotion();
    listenEl.removeEventListener("touchstart", onTouchStart);
    listenEl.removeEventListener("touchmove", onTouchMove, { capture: true });
    listenEl.removeEventListener("touchend", onTouchEnd);
    listenEl.removeEventListener("touchcancel", onTouchEnd);
    listenEl.removeEventListener("pointerdown", onPointerDown);
    listenEl.removeEventListener("pointermove", onPointerMove);
    listenEl.removeEventListener("pointerup", onPointerUp);
    listenEl.removeEventListener("pointercancel", onPointerUp);
    if (trackMode) listenEl.removeEventListener("wheel", onWheel);
  };
}
