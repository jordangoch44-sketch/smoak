"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { refreshApprovedSpecialistProfilesFromRemoteAsync } from "@/lib/approved-specialist-profiles-store";
import {
  isPullRefreshBlocked,
  pullRefreshSurface,
  requestPullRefresh,
  type PullRefreshSurface,
} from "@/lib/pull-to-refresh";
import { refreshSpecialistApplicationsFromRemoteAsync } from "@/lib/specialist-application-storage";

const ARM_PX = 8;
const TRIGGER_PX = 76;
/** Page tracks the finger up to here, then resists so it cannot leave the screen. */
const DIRECT_PX = 128;

type Phase = "idle" | "pull" | "ready" | "refresh";

function isTypingField(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(target.closest("input, textarea, select, [contenteditable='true']"))
  );
}

function atScrollTop(target: EventTarget | null): boolean {
  if (document.body.classList.contains("specialist-live-profile-open")) {
    const page = document.querySelector(".specialist-live-page__body");
    if (page instanceof HTMLElement) return page.scrollTop <= 1;
    return false;
  }
  if (document.body.classList.contains("inquiry-inbox-tab-open")) {
    const inbox = document.querySelector(".inquiry-inbox-page__body");
    if (inbox instanceof HTMLElement) return inbox.scrollTop <= 1;
  }

  let node = target instanceof Element ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node instanceof HTMLElement) {
      const overflowY = window.getComputedStyle(node).overflowY;
      const scrolls =
        (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
        node.scrollHeight > node.clientHeight + 1;
      if (scrolls && node.scrollTop > 1) return false;
    }
    node = node.parentElement;
  }

  const main = document.querySelector(".app-main");
  if (main instanceof HTMLElement && main.scrollTop > 1) return false;
  const y = window.scrollY || document.documentElement.scrollTop || 0;
  return y <= 1;
}

/** Nearly 1:1 with the finger, then a short rubber-band. */
function pageTravel(dy: number): number {
  if (dy <= DIRECT_PX) return dy;
  const extra = dy - DIRECT_PX;
  return DIRECT_PX + extra * 0.28;
}

function contentToShift(): HTMLElement | null {
  if (document.body.classList.contains("specialist-live-profile-open")) {
    const page = document.querySelector(".specialist-live-page");
    return page instanceof HTMLElement ? page : null;
  }
  if (document.body.classList.contains("inquiry-inbox-tab-open")) {
    const page = document.querySelector(".inquiry-inbox-page");
    if (page instanceof HTMLElement) return page;
  }
  const frame = document.querySelector(".app-frame");
  return frame instanceof HTMLElement ? frame : null;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function PullToRefreshGesture() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const surface = pullRefreshSurface(pathname, searchParams);
  const surfaceRef = useRef<PullRefreshSurface | null>(surface);
  const routerRef = useRef(router);
  const barRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<Phase>("idle");
  const [phase, setPhase] = useState<Phase>("idle");

  surfaceRef.current = surface;
  routerRef.current = router;

  useEffect(() => {
    phaseRef.current = "idle";
    setPhase("idle");
    document.querySelectorAll(".pull-refresh-shift").forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      node.style.transition = "";
      node.style.transform = "";
      node.classList.remove("pull-refresh-shift");
    });
    if (barRef.current) barRef.current.style.opacity = "0";
    if (veilRef.current) {
      veilRef.current.style.transition = "none";
      veilRef.current.style.height = "0px";
    }
  }, [surface]);

  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let base = 0;
    let tracking = false;
    let travel = 0;
    let refreshing = false;
    let shiftGen = 0;
    let gestureToken = 0;
    let shifted: HTMLElement | null = null;
    const HOLD_PX = 72;
    const HOLD_MS = 560;

    function setPhaseBoth(next: Phase) {
      if (next === phaseRef.current) return;
      phaseRef.current = next;
      setPhase(next);
    }

    function armVeil(ms: number | null) {
      const veil = veilRef.current;
      if (!veil) return;
      veil.style.transition =
        ms === null ? "none" : `height ${ms}ms cubic-bezier(0.22, 0.61, 0.36, 1)`;
    }

    function paintVeil(y: number) {
      const veil = veilRef.current;
      if (!veil) return;
      veil.style.height = y <= 0.5 ? "0px" : `${y}px`;
    }

    function paintBar(y: number, fade: boolean) {
      const node = barRef.current;
      if (!node) return;
      node.style.transition = fade ? "opacity 0.28s ease" : "none";
      node.style.opacity = y <= 1 ? "0" : String(Math.min(1, (y - 6) / 28));
    }

    function follow(y: number) {
      gestureToken += 1;
      shiftGen += 1;
      const el = shifted ?? contentToShift();
      if (!el) return;
      shifted = el;
      el.classList.add("pull-refresh-shift");
      el.style.transition = "none";
      el.style.transform = y <= 0.5 ? "" : `translate3d(0, ${y}px, 0)`;
      armVeil(null);
      paintVeil(y);
      paintBar(y, false);
    }

    function currentShift(el: HTMLElement): number {
      const value = window.getComputedStyle(el).transform;
      if (!value || value === "none") return 0;
      try {
        return Math.max(0, new DOMMatrix(value).m42);
      } catch {
        return 0;
      }
    }

    function clearShift(el: HTMLElement | null) {
      if (!el) return;
      el.style.transition = "";
      el.style.transform = "";
      el.classList.remove("pull-refresh-shift");
      if (shifted === el) shifted = null;
    }

    function glideTo(y: number, ms: number): Promise<void> {
      const el = shifted;
      if (!el) return Promise.resolve();
      const gen = ++shiftGen;
      const next = Math.max(0, y);
      el.classList.add("pull-refresh-shift");
      const glide = prefersReducedMotion()
        ? "none"
        : `transform ${ms}ms cubic-bezier(0.22, 0.61, 0.36, 1)`;
      el.style.transition = glide;
      armVeil(prefersReducedMotion() ? null : ms);
      void el.offsetHeight;
      el.style.transform =
        next <= 0.5 ? "translate3d(0, 0, 0)" : `translate3d(0, ${next}px, 0)`;
      paintVeil(next);
      travel = next;
      if (prefersReducedMotion()) return Promise.resolve();
      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        el.addEventListener(
          "transitionend",
          (event) => {
            if (event.propertyName !== "transform" || gen !== shiftGen) return;
            finish();
          },
          { once: true }
        );
        window.setTimeout(finish, ms + 50);
      });
    }

    function wait(ms: number): Promise<void> {
      return new Promise((resolve) => {
        window.setTimeout(resolve, ms);
      });
    }

    async function settleRelease(refreshSurface: PullRefreshSurface | null) {
      const token = ++gestureToken;
      const live = () => token === gestureToken && !tracking;
      if (refreshSurface) {
        refreshing = true;
        setPhaseBoth("refresh");
        paintBar(HOLD_PX, true);
        await glideTo(HOLD_PX, 320);
        const started = performance.now();
        await runRefresh(refreshSurface);
        const remain = HOLD_MS - (performance.now() - started);
        if (remain > 0) await wait(remain);
        if (!live()) {
          refreshing = false;
          return;
        }
        paintBar(0, true);
        await glideTo(0, 440);
        if (!live()) {
          refreshing = false;
          return;
        }
        clearShift(shifted);
        refreshing = false;
        setPhaseBoth("idle");
        return;
      }
      paintBar(0, true);
      setPhaseBoth("idle");
      await glideTo(0, 360);
      if (!live()) return;
      clearShift(shifted);
    }

    function onTouchStart(event: TouchEvent) {
      if (event.touches.length !== 1) return;
      const current = surfaceRef.current;
      if (!current || isPullRefreshBlocked()) return;
      if (
        current === "live" &&
        !document.body.classList.contains("specialist-live-profile-open")
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".mobile-bottom-nav, [role='dialog'], [aria-modal='true']")) {
        return;
      }
      if (isTypingField(target)) return;
      if (!atScrollTop(target)) return;
      const touch = event.touches[0];
      if (!touch) return;
      gestureToken += 1;
      const el = contentToShift();
      base = el ? currentShift(el) : 0;
      if (el && base > 0) shifted = el;
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
      travel = base;
    }

    function onTouchMove(event: TouchEvent) {
      if (!tracking || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (travel <= 0.5 && base <= 0.5 && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
        tracking = false;
        return;
      }
      const next = base + dy;
      if (next <= 0) {
        follow(0);
        setPhaseBoth("idle");
        return;
      }
      if (next < ARM_PX && base <= 0.5) return;
      if (event.cancelable) event.preventDefault();
      const y = pageTravel(next);
      travel = y;
      follow(y);
      setPhaseBoth(next >= TRIGGER_PX ? "ready" : "pull");
    }

    function onTouchEnd() {
      if (!tracking) return;
      tracking = false;
      const current = surfaceRef.current;
      const shouldRefresh =
        phaseRef.current === "ready" && Boolean(current) && !refreshing;
      void settleRelease(shouldRefresh && current ? current : null);
    }

    async function runRefresh(current: PullRefreshSurface) {
      const tasks: Array<Promise<unknown>> = [
        refreshApprovedSpecialistProfilesFromRemoteAsync(true),
      ];
      if (current !== "marketplace") {
        tasks.push(refreshSpecialistApplicationsFromRemoteAsync());
      }
      await Promise.all(tasks);
      requestPullRefresh(current);
      if (current !== "marketplace") {
        window.dispatchEvent(new Event("smoac:inquiry-updated"));
      }
      routerRef.current.refresh();
    }

    window.addEventListener("touchstart", onTouchStart, { passive: true, capture: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true, capture: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true, capture: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart, true);
      window.removeEventListener("touchmove", onTouchMove, true);
      window.removeEventListener("touchend", onTouchEnd, true);
      window.removeEventListener("touchcancel", onTouchEnd, true);
    };
  }, []);

  return (
    <>
      <div ref={veilRef} className="pull-refresh-veil" aria-hidden />
      <div className="pull-refresh" aria-hidden={phase !== "refresh"}>
        <div
          ref={barRef}
          className={
            phase === "refresh" ? "pull-refresh__bar pull-refresh__bar--run" : "pull-refresh__bar"
          }
          role={phase === "refresh" ? "status" : undefined}
          aria-label={phase === "refresh" ? "Refreshing" : undefined}
        >
          <span className="pull-refresh__bar-fill" />
        </div>
      </div>
    </>
  );
}

export function PullToRefresh() {
  return (
    <Suspense fallback={null}>
      <PullToRefreshGesture />
    </Suspense>
  );
}
