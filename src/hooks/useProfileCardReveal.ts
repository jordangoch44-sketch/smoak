"use client";

import { useLayoutEffect, useState } from "react";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { shouldRevealProfileFromCard } from "@/lib/profile-card-reveal";
import type { TrainerPublicIdentity } from "@/lib/trainer-profile-path";

export type ProfileCardRevealPhase = "idle" | "wait" | "play";

/** Matches `.profile-sheet--to` and `profile-intercept-rise`. */
const SLIDE_UP_MS = 850;
const SLIDE_UP_SAFETY_MS = SLIDE_UP_MS + 220;

function sheetSlideDone(): boolean | null {
  const sheet = document.querySelector(".profile-sheet");
  if (!(sheet instanceof HTMLElement)) return null;
  return sheet.classList.contains("profile-sheet--settled");
}

function interceptSlideDone(): boolean | null {
  const dialog = document.querySelector(".profile-intercept-dialog");
  if (!(dialog instanceof HTMLElement)) return null;
  if (getComputedStyle(dialog).animationName === "none") return true;
  const animations = dialog.getAnimations();
  if (animations.length === 0) return false;
  return animations.every(
    (animation) =>
      animation.playState === "finished" || animation.playState === "idle"
  );
}

function profileSlideUpDone(): boolean {
  const sheetDone = sheetSlideDone();
  if (sheetDone != null) return sheetDone;
  const interceptDone = interceptSlideDone();
  if (interceptDone != null) return interceptDone;
  return false;
}

/** After a card tap, hold the hero name/price until the profile has slid up. */
export function useProfileCardReveal(
  trainer: TrainerPublicIdentity,
  enabled: boolean
): ProfileCardRevealPhase {
  const reduceMotion = usePrefersReducedMotion();
  const [phase, setPhase] = useState<ProfileCardRevealPhase>("idle");

  useLayoutEffect(() => {
    if (!enabled || reduceMotion) {
      setPhase("idle");
      return;
    }
    if (!shouldRevealProfileFromCard(trainer)) {
      setPhase("idle");
      return;
    }

    setPhase("wait");

    let cancelled = false;
    let raf = 0;
    const play = () => {
      if (cancelled) return;
      cancelled = true;
      setPhase("play");
    };

    const tryPlay = () => {
      if (cancelled) return;
      if (!profileSlideUpDone()) return;
      raf = window.requestAnimationFrame(play);
    };

    const observer = new MutationObserver(tryPlay);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class"],
    });

    const onMotionEnd = () => tryPlay();
    document.addEventListener("transitionend", onMotionEnd, true);
    document.addEventListener("animationend", onMotionEnd, true);

    const poll = window.setInterval(tryPlay, 50);
    const safety = window.setTimeout(play, SLIDE_UP_SAFETY_MS);
    tryPlay();

    return () => {
      cancelled = true;
      observer.disconnect();
      document.removeEventListener("transitionend", onMotionEnd, true);
      document.removeEventListener("animationend", onMotionEnd, true);
      window.clearInterval(poll);
      window.clearTimeout(safety);
      window.cancelAnimationFrame(raf);
    };
  }, [enabled, reduceMotion, trainer.id, trainer.slug]);

  return phase;
}
