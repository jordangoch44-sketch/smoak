"use client";

import { useEffect } from "react";

const FOCUS_CLASS = "specialist-settings-focus";

const EDITABLE_SELECTOR = [
  "textarea:not([disabled])",
  "input:not([disabled]):not([type='button']):not([type='submit']):not([type='reset']):not([type='checkbox']):not([type='radio']):not([type='file']):not([type='hidden']):not([type='range']):not([type='color']):not([type='image'])",
].join(",");

/**
 * The element that should wear the credentials focus ring.
 * Prefixed money fields ring the whole box, including the `$`.
 */
export function specialistSettingsFocusShell(
  target: EventTarget | null,
  root: HTMLElement | null
): HTMLElement | null {
  if (!root || !(target instanceof Element) || !root.contains(target)) {
    return null;
  }
  const field = target.closest(EDITABLE_SELECTOR);
  if (!(field instanceof HTMLElement) || !root.contains(field)) return null;
  const moneyBox = field.closest(".specialist-pricing-money__box");
  if (moneyBox instanceof HTMLElement && root.contains(moneyBox)) {
    return moneyBox;
  }
  return field;
}

/**
 * Paint the credentials ring on the field that actually has focus.
 * iOS can move the caret with a tap or the keyboard’s previous/next
 * controls without a reliable focus event, and a re-render can strip a
 * class that was added only from that event. Follow document.activeElement
 * so the previous field cannot keep the ring.
 */
export function useSpecialistSettingsFieldFocus(root: HTMLElement | null) {
  useEffect(() => {
    if (!root) return;
    let current: HTMLElement | null = null;
    let frame = 0;

    function apply(next: HTMLElement | null) {
      if (next === current) {
        if (next && !next.classList.contains(FOCUS_CLASS)) {
          next.classList.add(FOCUS_CLASS);
        }
        return;
      }
      current?.classList.remove(FOCUS_CLASS);
      current = next;
      next?.classList.add(FOCUS_CLASS);
    }

    function sync(target: EventTarget | null) {
      apply(specialistSettingsFocusShell(target, root));
    }

    function reaffirm() {
      if (!root?.isConnected) return;
      sync(document.activeElement);
    }

    function onFocusIn(event: FocusEvent) {
      sync(event.target);
    }

    function onFocusOut() {
      queueMicrotask(reaffirm);
    }

    function tick() {
      reaffirm();
      frame = window.requestAnimationFrame(tick);
    }

    root.addEventListener("focusin", onFocusIn, true);
    root.addEventListener("focus", onFocusIn, true);
    root.addEventListener("focusout", onFocusOut, true);
    root.addEventListener("input", onFocusOut, true);
    document.addEventListener("selectionchange", reaffirm);
    frame = window.requestAnimationFrame(tick);
    reaffirm();

    return () => {
      window.cancelAnimationFrame(frame);
      root.removeEventListener("focusin", onFocusIn, true);
      root.removeEventListener("focus", onFocusIn, true);
      root.removeEventListener("focusout", onFocusOut, true);
      root.removeEventListener("input", onFocusOut, true);
      document.removeEventListener("selectionchange", reaffirm);
      current?.classList.remove(FOCUS_CLASS);
      current = null;
    };
  }, [root]);
}
