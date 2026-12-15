"use client";

import { useEffect, type RefObject } from "react";

const OPEN_PX = 80;
const CLOSE_PX = 40;

function coarsePointer(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}

function keyboardOverlap(): number {
  const viewport = window.visualViewport;
  if (!viewport) return 0;
  return Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
}

/** Let the keyboard cover the sheet instead of resizing the page under it. */
function holdKeyboardOverlay(): () => void {
  if (!coarsePointer()) return () => {};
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

function isTypingField(target: EventTarget | null): target is HTMLElement {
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

/**
 * Keep Save and Cancel where they were when the keyboard opens.
 * The sheet stays full height, the keyboard covers the action row, and the
 * focused field scrolls into the space above the keys.
 */
export function useSpecialistSettingsKeyboard(
  root: HTMLElement | null,
  pausedRef?: RefObject<boolean>
): void {
  useEffect(() => {
    if (!root) return;
    const releaseOverlay = holdKeyboardOverlay();
    const viewport = window.visualViewport;
    let lastOverlap = keyboardOverlap();
    let typing = false;
    let settleTimer = 0;
    let restWidth = 0;

    function dialogOf(): HTMLElement | null {
      const dialog = root?.querySelector(".specialist-live-sheet__dialog");
      return dialog instanceof HTMLElement ? dialog : null;
    }

    function bodyOf(): HTMLElement | null {
      const body = root?.querySelector(".specialist-live-sheet__body");
      return body instanceof HTMLElement ? body : null;
    }

    function rememberRestHeight() {
      const dialog = dialogOf();
      if (!dialog) return;
      const height = dialog.offsetHeight;
      const width = dialog.offsetWidth;
      if (height <= 0) return;
      const stored = Number(dialog.dataset.restHeight || 0);
      const widthChanged = Math.abs(width - restWidth) > 40;
      /* A keyboard resize makes the dialog shorter without changing its
         width. Keep the taller resting height so Save and Cancel cannot
         lock into the raised position. */
      if (stored > height + 2 && !widthChanged) return;
      restWidth = width;
      dialog.dataset.restHeight = String(height);
    }

    function clearFrame() {
      typing = false;
      root?.classList.remove("specialist-live-sheet--typing");
      root?.style.removeProperty("--specialist-keyboard-cover");
      const dialog = dialogOf();
      const body = bodyOf();
      if (dialog) {
        dialog.style.height = "";
        dialog.style.maxHeight = "";
      }
      if (body) body.style.maxHeight = "";
    }

    function reveal() {
      if (!root || pausedRef?.current) return;
      const active = document.activeElement;
      const body = bodyOf();
      if (!isTypingField(active) || !root.contains(active) || !body) return;
      const shell = active.closest(".specialist-pricing-money__box");
      const field = (
        shell instanceof HTMLElement ? shell : active
      ).getBoundingClientRect();
      const frame = body.getBoundingClientRect();
      const visibleBottom = viewport
        ? viewport.offsetTop + viewport.height
        : window.innerHeight;
      const topLimit = frame.top + 12;
      const bottomLimit = Math.min(frame.bottom, visibleBottom) - 12;
      if (bottomLimit - topLimit < 48) return;
      const overflowBottom = field.bottom - bottomLimit;
      const overflowTop = topLimit - field.top;
      if (field.height > bottomLimit - topLimit) {
        if (Math.abs(overflowTop) > 1) body.scrollTop -= overflowTop;
        return;
      }
      if (overflowBottom > 1) body.scrollTop += overflowBottom;
      else if (overflowTop > 1) body.scrollTop -= overflowTop;
    }

    function fit() {
      if (!root || !coarsePointer() || pausedRef?.current) return;
      const overlap = keyboardOverlap();
      const open = typing ? overlap > CLOSE_PX : overlap > OPEN_PX;
      if (!open) {
        if (typing) clearFrame();
        rememberRestHeight();
        lastOverlap = overlap;
        return;
      }
      rememberRestHeight();
      const dialog = dialogOf();
      const body = bodyOf();
      const actions = root.querySelector(".specialist-live-sheet__actions");
      const actionsTop =
        actions instanceof HTMLElement
          ? actions.getBoundingClientRect().top
          : Number.POSITIVE_INFINITY;
      const bodyTop = body?.getBoundingClientRect().top ?? 0;
      const visibleBottom = viewport
        ? viewport.offsetTop + viewport.height
        : window.innerHeight;
      typing = true;
      root.classList.add("specialist-live-sheet--typing");
      root.style.setProperty(
        "--specialist-keyboard-cover",
        `${Math.round(overlap)}px`
      );
      if (dialog?.dataset.restHeight) {
        dialog.style.height = `${dialog.dataset.restHeight}px`;
        dialog.style.maxHeight = `${dialog.dataset.restHeight}px`;
      }
      if (body) {
        const limit = Math.min(visibleBottom, actionsTop);
        body.style.maxHeight = `${Math.max(96, Math.round(limit - bodyTop - 8))}px`;
      }
      const changed = Math.abs(overlap - lastOverlap) > 12;
      lastOverlap = overlap;
      if (changed) window.requestAnimationFrame(reveal);
    }

    function markDoneKey(target: EventTarget | null) {
      if (!coarsePointer() || !root) return;
      const field =
        target instanceof Element ? target.closest("input") : null;
      if (
        field instanceof HTMLInputElement &&
        root.contains(field) &&
        isTypingField(field) &&
        !field.enterKeyHint
      ) {
        field.enterKeyHint = "done";
      }
    }

    function onPointerDown(event: PointerEvent) {
      markDoneKey(event.target);
    }

    function onFocusIn(event: FocusEvent) {
      markDoneKey(event.target);
      window.requestAnimationFrame(reveal);
    }

    function onFocusOut() {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(fit, 280);
    }

    function onWindowResize() {
      if (typing || pausedRef?.current) {
        fit();
        return;
      }
      rememberRestHeight();
    }

    function onDoneKey(event: KeyboardEvent) {
      if (!coarsePointer() || !root) return;
      if (event.key !== "Enter" || event.defaultPrevented || event.isComposing) {
        return;
      }
      const target = event.target;
      if (!(target instanceof HTMLInputElement) || !root.contains(target)) return;
      if (target.enterKeyHint === "next" || target.enterKeyHint === "enter") return;
      event.preventDefault();
      target.blur();
    }

    rememberRestHeight();
    const measure = window.requestAnimationFrame(() => {
      rememberRestHeight();
      fit();
    });
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    window.addEventListener("resize", onWindowResize);
    root.addEventListener("pointerdown", onPointerDown, true);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    window.addEventListener("keydown", onDoneKey);
    return () => {
      window.cancelAnimationFrame(measure);
      window.clearTimeout(settleTimer);
      releaseOverlay();
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      window.removeEventListener("resize", onWindowResize);
      root.removeEventListener("pointerdown", onPointerDown, true);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("keydown", onDoneKey);
      clearFrame();
    };
  }, [pausedRef, root]);
}
