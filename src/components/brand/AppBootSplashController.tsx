"use client";

import { useLayoutEffect, useRef } from "react";

/** Matches the 1.7s `.smoac-loader` cycle in smoac-loader.css. */
const DRAW_CYCLE_MS = 1700;
const MIN_DRAW_CYCLES = 2;
/** Ribbons travel on before the S starts. Kept in step with the CSS enter. */
const BACKGROUND_MS = 1250;
const MAX_VISIBLE_MS = 12_000;
const ZOOM_MS = 720;

function isNativeCapacitor(): boolean {
  const capacitor = (
    window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean };
    }
  ).Capacitor;
  return Boolean(
    capacitor &&
      typeof capacitor.isNativePlatform === "function" &&
      capacitor.isNativePlatform()
  );
}

function bootStartedAt(): number {
  const parsed = Number(document.documentElement.dataset.smoacBoot);
  return Number.isFinite(parsed) ? parsed : performance.now();
}

function fontsReady(): boolean {
  return !document.fonts || document.fonts.status === "loaded";
}

function marketplaceReady(): boolean {
  const hero = document.querySelector(".home-hero--discovery");
  if (!(hero instanceof HTMLElement)) return false;
  const box = hero.getBoundingClientRect();
  if (box.height <= 80 || box.width <= 80) return false;
  if (document.querySelector(".home-page--discovery .home-route-loading")) {
    return false;
  }

  const images = document.querySelectorAll(
    ".home-page--discovery .home-portrait-card img"
  );
  for (const node of images) {
    if (!(node instanceof HTMLImageElement)) continue;
    if (node.loading === "lazy") continue;
    if (!node.complete) return false;
  }

  return fontsReady();
}

function otherRouteReady(): boolean {
  const page = document.querySelector(".app-main");
  return (
    page instanceof HTMLElement &&
    page.getBoundingClientRect().height > 120 &&
    fontsReady()
  );
}

/**
 * Lets the ribbons slide in, then draws the S (and its star) twice.
 * Stays longer if Marketplace or another cold-start route is still loading.
 * Then zooms off.
 * The splash node stays under React — removing it directly makes Safari
 * throw NotFoundError on the next insertBefore / removeChild.
 *
 * Readiness is checked on a timer, not every animation frame. A layout
 * read on each frame forces WebKit to repaint the ribbons and the S.
 */
export function AppBootSplashController({
  onDraw,
  onZoom,
  onDone,
}: {
  onDraw: () => void;
  onZoom: () => void;
  onDone: () => void;
}) {
  const onDrawRef = useRef(onDraw);
  const onZoomRef = useRef(onZoom);
  const onDoneRef = useRef(onDone);
  onDrawRef.current = onDraw;
  onZoomRef.current = onZoom;
  onDoneRef.current = onDone;

  useLayoutEffect(() => {
    if (isNativeCapacitor()) {
      document.documentElement.classList.add("native-app");
    }
    if (!document.documentElement.classList.contains("native-app")) {
      onDoneRef.current();
      return;
    }

    let finished = false;
    let drawTimer = 0;
    let pollTimer = 0;
    let zoomTimer = 0;
    const started = bootStartedAt();
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const introMs = reduceMotion ? 0 : BACKGROUND_MS;
    const minVisibleMs = reduceMotion
      ? DRAW_CYCLE_MS
      : introMs + DRAW_CYCLE_MS * MIN_DRAW_CYCLES;

    const finish = () => {
      if (finished) return;
      finished = true;
      onZoomRef.current();
      zoomTimer = window.setTimeout(() => onDoneRef.current(), ZOOM_MS);
    };

    const elapsed = () => performance.now() - started;

    drawTimer = window.setTimeout(
      () => {
        if (!finished) onDrawRef.current();
      },
      Math.max(0, introMs - elapsed())
    );

    const poll = () => {
      if (finished) return;
      const now = elapsed();
      const onHome = window.location.pathname === "/";
      const contentReady = onHome ? marketplaceReady() : otherRouteReady();
      if (now >= MAX_VISIBLE_MS || (now >= minVisibleMs && contentReady)) {
        finish();
        return;
      }
      pollTimer = window.setTimeout(poll, 250);
    };

    pollTimer = window.setTimeout(poll, Math.max(0, minVisibleMs - elapsed()));

    return () => {
      window.clearTimeout(drawTimer);
      window.clearTimeout(pollTimer);
      window.clearTimeout(zoomTimer);
    };
  }, []);

  return null;
}
