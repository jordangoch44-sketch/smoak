"use client";

import { useEffect, useLayoutEffect, useSyncExternalStore, type RefObject } from "react";

const OPEN_PX = 80;

function coarsePointer(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}

function subscribeCoarsePointer(onChange: () => void): () => void {
  const query = window.matchMedia("(pointer: coarse)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useCoarsePointer(): boolean {
  return useSyncExternalStore(subscribeCoarsePointer, coarsePointer, () => false);
}

function keyboardOverlap(): number {
  const viewport = window.visualViewport;
  if (!viewport) return 0;
  return Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
}

/** Safari's toolbar covers less than this. A keyboard covers more. */
const TOOLBAR_GAP_PX = 140;

/** The on-screen frame. innerHeight continues under the browser toolbar. */
function visibleFrameHeight(restingHeight: number): number {
  const layout = Math.max(window.innerHeight, restingHeight);
  const viewport = window.visualViewport;
  if (!viewport) return layout;
  const visible = Math.round(viewport.offsetTop + viewport.height);
  const covered = Math.max(0, layout - visible);
  if (covered > TOOLBAR_GAP_PX) return layout;
  return Math.max(200, Math.min(layout, visible));
}

/** Let the keyboard cover the sheet instead of resizing the page under it. */
function holdKeyboardOverlay(): () => void {
  const meta = document.querySelector('meta[name="viewport"]');
  if (!(meta instanceof HTMLMetaElement)) return () => {};
  const original = meta.getAttribute("content") ?? "";
  const next = original.includes("interactive-widget=")
    ? original.replace(
        /interactive-widget=\s*[^,\s]+/,
        "interactive-widget=overlays-content"
      )
    : `${original}${original ? ", " : ""}interactive-widget=overlays-content`;
  if (next !== original) meta.setAttribute("content", next);
  return () => {
    meta.setAttribute("content", original);
  };
}

function isTextEntry(target: EventTarget | null): target is HTMLElement {
  if (target instanceof HTMLTextAreaElement) return !target.disabled;
  if (!(target instanceof HTMLInputElement) || target.disabled) return false;
  return ![
    "button",
    "submit",
    "reset",
    "checkbox",
    "radio",
    "file",
    "hidden",
    "range",
    "color",
    "image",
  ].includes(target.type);
}

function canScroll(node: HTMLElement, delta: number): boolean {
  const overflowY = getComputedStyle(node).overflowY;
  if (overflowY !== "auto" && overflowY !== "scroll" && overflowY !== "overlay") return false;
  if (node.scrollHeight <= node.clientHeight + 1) return false;
  if (delta > 0) return node.scrollTop + node.clientHeight < node.scrollHeight - 1;
  return node.scrollTop > 0;
}

/**
 * While the inquiry sheet is open, a drag in the message field must move the
 * sheet — not the profile underneath. iOS chains that gesture to the page
 * behind a focused text box.
 */
export function useInquirySheetScroll(
  open: boolean,
  rootRef: RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    if (!open) return;
    let detach = () => {};
    let frame = 0;

    function attach() {
      const root = rootRef.current;
      if (!root) {
        frame = window.requestAnimationFrame(attach);
        return;
      }
      const sheetRoot: HTMLElement = root;

      let lastY = 0;
      let tracking = false;
      let fromHandle = false;
      const frozen: { node: HTMLElement; top: number }[] = [];

      function collectFrozen() {
        document
          .querySelectorAll(".profile-sheet__body, .profile-intercept-dialog__body, .app-main")
          .forEach((node) => {
            if (!(node instanceof HTMLElement) || sheetRoot.contains(node)) return;
            if (frozen.some((item) => item.node === node)) return;
            frozen.push({ node, top: node.scrollTop });
          });
      }

      function editingField(): boolean {
        const active = document.activeElement;
        return (
          (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
          sheetRoot.contains(active)
        );
      }

      function pinBackground() {
        collectFrozen();
        if (!editingField()) {
          if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
          const scroller = document.scrollingElement;
          if (scroller && scroller.scrollTop !== 0) scroller.scrollTop = 0;
        }
        for (const item of frozen) {
          if (item.node.scrollTop !== item.top) item.node.scrollTop = item.top;
        }
      }

      function onStart(event: TouchEvent) {
        if (event.touches.length !== 1) return;
        const target = event.target;
        if (!(target instanceof Element) || !sheetRoot.contains(target)) {
          tracking = false;
          return;
        }
        tracking = true;
        fromHandle = Boolean(target.closest(".inquiry-sheet__handle-hit"));
        lastY = event.touches[0]?.clientY ?? 0;
      }

      function onMove(event: TouchEvent) {
        if (!tracking || fromHandle || event.touches.length !== 1) return;
        const y = event.touches[0]?.clientY ?? lastY;
        const delta = lastY - y;
        lastY = y;
        const target = event.target;
        if (!(target instanceof Element) || !sheetRoot.contains(target)) return;
        const field = target.closest("textarea, input");
        if (field instanceof HTMLElement && canScroll(field, delta)) {
          field.scrollTop += delta;
        } else {
          const body = target.closest(".inquiry-sheet__body");
          const sheet = target.closest(".inquiry-sheet");
          if (body instanceof HTMLElement && canScroll(body, delta)) {
            body.scrollTop += delta;
          } else if (sheet instanceof HTMLElement && canScroll(sheet, delta)) {
            sheet.scrollTop += delta;
          }
        }
        event.preventDefault();
        pinBackground();
      }

      function onScroll(event: Event) {
        const target = event.target;
        if (target instanceof Node && sheetRoot.contains(target)) return;
        pinBackground();
      }

      collectFrozen();
      sheetRoot.addEventListener("touchstart", onStart, { passive: true });
      document.addEventListener("touchmove", onMove, { passive: false, capture: true });
      document.addEventListener("scroll", onScroll, true);
      detach = () => {
        sheetRoot.removeEventListener("touchstart", onStart);
        document.removeEventListener("touchmove", onMove, true);
        document.removeEventListener("scroll", onScroll, true);
      };
    }

    attach();
    return () => {
      window.cancelAnimationFrame(frame);
      detach();
    };
  }, [open, rootRef]);
}

/**
 * Last-step account fields. The sheet and Continue & Send stay where they
 * were; the keyboard covers them. A text field moves only when the keys
 * cover it, and then only to the center of the space still on screen.
 */
export function useInquiryAccountKeyboard(
  active: boolean,
  rootRef: RefObject<HTMLElement | null>,
  sheetRef: RefObject<HTMLElement | null>,
  restingHeightRef?: RefObject<number>
): void {
  useLayoutEffect(() => {
    if (!active) return;
    const root = rootRef.current;
    const sheet = sheetRef.current;
    if (!root || !sheet) return;
    const rootNode: HTMLElement = root;
    const sheetNode: HTMLElement = sheet;

    const releaseOverlay = holdKeyboardOverlay();
    const html = document.documentElement;
    let locked = false;
    let savedScroll: number | null = null;
    let padBase = -1;
    let padExtra = 0;
    let lastOverlap = keyboardOverlap();
    let centerTimer = 0;
    let restoreTimer = 0;
    let pinning = false;
    const frozen: { node: HTMLElement; top: number }[] = [];

    const resting = restingHeightRef?.current ?? 0;
    let frameHeight = visibleFrameHeight(resting);
    if (frameHeight >= 200) {
      html.style.setProperty("--inquiry-account-hold", `${Math.round(frameHeight)}px`);
    }
    html.classList.add("inquiry-account-hold");

    function collectFrozen() {
      const selectors = [
        ".profile-sheet__body",
        ".profile-intercept-dialog__body",
        ".app-main",
      ];
      for (const selector of selectors) {
        document.querySelectorAll(selector).forEach((node) => {
          if (!(node instanceof HTMLElement) || rootNode.contains(node)) return;
          if (frozen.some((item) => item.node === node)) return;
          frozen.push({ node, top: node.scrollTop });
        });
      }
    }

    /** iOS reveals a focused field by scrolling the page under the sheet. Put that scroll back. */
    function fieldInSheet(): boolean {
      const active = document.activeElement;
      return isTextEntry(active) && rootNode.contains(active);
    }

    function pinBackground() {
      if (pinning) return;
      pinning = true;
      collectFrozen();
      /* scrollTo while a field is focused resets iOS's visual viewport and
         the whole sheet jumps, then settles on the next field. */
      if (!fieldInSheet()) {
        if (window.scrollX !== 0 || window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
        const scroller = document.scrollingElement;
        if (scroller && (scroller.scrollTop !== 0 || scroller.scrollLeft !== 0)) {
          scroller.scrollTop = 0;
          scroller.scrollLeft = 0;
        }
      }
      for (const item of frozen) {
        if (item.node.scrollTop !== item.top) item.node.scrollTop = item.top;
      }
      pinning = false;
    }

    function lockSizes(): boolean {
      if (locked) return true;
      const covered = keyboardOverlap();
      /* A keyboard still closing would measure the sheet too short. The
         toolbar gap is smaller than that and has to shrink the frame, or the
         sign-in line stays under Safari's bar. */
      if (covered > TOOLBAR_GAP_PX) return false;
      const rootHeight = visibleFrameHeight(restingHeightRef?.current ?? 0);
      if (rootHeight >= 200) {
        frameHeight = rootHeight;
        html.style.setProperty("--inquiry-account-hold", `${Math.round(rootHeight)}px`);
      }
      const rootStyle = getComputedStyle(rootNode);
      const frame =
        rootNode.clientHeight -
        (Number.parseFloat(rootStyle.paddingTop) || 0) -
        (Number.parseFloat(rootStyle.paddingBottom) || 0);
      const measured = sheetNode.getBoundingClientRect().height;
      /* A form taller than the phone used to lock that full height and clip
         the header. Keep the sheet inside the frame so only the form scrolls. */
      const sheetHeight = frame >= 80 ? Math.min(measured, frame) : measured;
      if (frameHeight < 200 || sheetHeight < 80) return false;
      html.style.setProperty("--inquiry-account-sheet", `${Math.round(sheetHeight)}px`);
      locked = true;
      return true;
    }

    function scrollerOf(field: HTMLElement): HTMLElement | null {
      const body = field.closest(".inquiry-sheet__body");
      if (body instanceof HTMLElement) {
        const overflowY = getComputedStyle(body).overflowY;
        if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
          return body;
        }
      }
      const sheet = field.closest(".inquiry-sheet");
      return sheet instanceof HTMLElement ? sheet : null;
    }

    function rememberPadding(scroller: HTMLElement) {
      if (padBase >= 0) return;
      padBase = Number.parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
    }

    function restoreScroller() {
      const active = document.activeElement;
      const scroller =
        active instanceof HTMLElement ? scrollerOf(active) : null;
      const body =
        scroller ?? rootNode.querySelector(".inquiry-sheet__body");
      if (body instanceof HTMLElement) {
        body.style.paddingBottom = "";
        if (savedScroll != null) body.scrollTop = savedScroll;
      }
      savedScroll = null;
      padBase = -1;
      padExtra = 0;
    }

    function centerField(field: HTMLElement) {
      if (!locked && !lockSizes()) return;
      const scroller = scrollerOf(field);
      const viewport = window.visualViewport;
      if (!scroller || !viewport) return;
      if (keyboardOverlap() < OPEN_PX) return;

      const rect = field.getBoundingClientRect();
      const scrollerRect = scroller.getBoundingClientRect();
      /* visualViewport and getBoundingClientRect share the same origin. */
      const keyboardLine = viewport.height;
      const bandTop = Math.max(scrollerRect.top, 8) + 8;
      const bandBottom = Math.min(scrollerRect.bottom, keyboardLine) - 12;
      if (bandBottom - bandTop < 48) return;
      const blocked = rect.bottom > bandBottom || rect.top < bandTop;
      if (!blocked) return;

      const bandCenter = (bandTop + bandBottom) / 2;
      const delta = rect.top + rect.height / 2 - bandCenter;
      if (Math.abs(delta) < 2) return;

      if (savedScroll == null) savedScroll = scroller.scrollTop;
      if (delta > 0) {
        const room = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
        if (room < delta - 1) {
          rememberPadding(scroller);
          padExtra += Math.ceil(delta - room + 16);
          scroller.style.paddingBottom = `${padBase + padExtra}px`;
        }
      }
      scroller.scrollTop += delta;
    }

    function centerActive() {
      const active = document.activeElement;
      if (!isTextEntry(active) || !rootNode.contains(active)) return;
      centerField(active);
      centerField(active);
    }

    function scheduleCenter() {
      window.clearTimeout(centerTimer);
      centerTimer = window.setTimeout(centerActive, 340);
    }

    function onViewport() {
      pinBackground();
      const next = keyboardOverlap();
      const closing = lastOverlap > OPEN_PX && next < lastOverlap - 0.5;
      lastOverlap = next;
      if (!locked) lockSizes();
      if (fieldInSheet()) {
        window.clearTimeout(restoreTimer);
        if (next >= OPEN_PX) scheduleCenter();
        return;
      }
      if (closing || next < OPEN_PX) {
        window.clearTimeout(centerTimer);
        window.clearTimeout(restoreTimer);
        if (next < 1) restoreScroller();
        else {
          restoreTimer = window.setTimeout(() => {
            if (keyboardOverlap() < OPEN_PX) restoreScroller();
          }, 400);
        }
        return;
      }
      window.clearTimeout(restoreTimer);
      scheduleCenter();
    }

    function onFocusIn(event: FocusEvent) {
      if (!isTextEntry(event.target) || !rootNode.contains(event.target)) return;
      window.clearTimeout(restoreTimer);
      scheduleCenter();
    }

    function onBackgroundScroll(event: Event) {
      const target = event.target;
      if (target instanceof Node && rootNode.contains(target)) return;
      pinBackground();
    }

    lockSizes();
    pinBackground();
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", onViewport);
    viewport?.addEventListener("scroll", onViewport);
    window.addEventListener("resize", onViewport);
    window.addEventListener("scroll", onBackgroundScroll);
    document.addEventListener("scroll", onBackgroundScroll, true);
    rootNode.addEventListener("focusin", onFocusIn);

    return () => {
      window.clearTimeout(centerTimer);
      window.clearTimeout(restoreTimer);
      releaseOverlay();
      html.classList.remove("inquiry-account-hold");
      html.style.removeProperty("--inquiry-account-hold");
      html.style.removeProperty("--inquiry-account-sheet");
      restoreScroller();
      viewport?.removeEventListener("resize", onViewport);
      viewport?.removeEventListener("scroll", onViewport);
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("scroll", onBackgroundScroll);
      document.removeEventListener("scroll", onBackgroundScroll, true);
      rootNode.removeEventListener("focusin", onFocusIn);
    };
  }, [active, restingHeightRef, rootRef, sheetRef]);
}
