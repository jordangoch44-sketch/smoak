"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { useAuthSession } from "@/hooks/useAuthSession";
import { afterLogoutNavigation } from "@/lib/logout-with-toast";
import "@/styles/trust-sheet.css";

const HOLD_TO_CONFIRM_MS = 2000;
const HOLD_DRAIN_MS = 200;

interface HoldToDeleteButtonProps {
  className?: string;
  busy: boolean;
  onHoldComplete: () => void;
}

function HoldToDeleteButton({
  className,
  busy,
  onHoldComplete,
}: HoldToDeleteButtonProps) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const progressRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const onHoldCompleteRef = useRef(onHoldComplete);

  useEffect(() => {
    onHoldCompleteRef.current = onHoldComplete;
  }, [onHoldComplete]);

  const stopAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const applyProgress = useCallback((value: number) => {
    progressRef.current = value;
    setProgress(value);
  }, []);

  const startHold = useCallback(() => {
    if (busy || completedRef.current) return;
    stopAnimation();
    setHolding(true);
    const startedAt = performance.now();
    const startProgress = progressRef.current;
    const tick = (now: number) => {
      const next = Math.min(
        1,
        startProgress + (now - startedAt) / HOLD_TO_CONFIRM_MS,
      );
      applyProgress(next);
      if (next >= 1) {
        rafRef.current = null;
        completedRef.current = true;
        setHolding(false);
        onHoldCompleteRef.current();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [busy, stopAnimation, applyProgress]);

  const cancelHold = useCallback(() => {
    if (completedRef.current) return;
    stopAnimation();
    setHolding(false);
    const startProgress = progressRef.current;
    if (startProgress <= 0) {
      applyProgress(0);
      return;
    }
    const startedAt = performance.now();
    const drainMs = Math.max(1, HOLD_DRAIN_MS * startProgress);
    const tick = (now: number) => {
      const next = Math.max(0, startProgress * (1 - (now - startedAt) / drainMs));
      applyProgress(next);
      if (next <= 0) {
        rafRef.current = null;
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopAnimation, applyProgress]);

  // Releasing the pointer anywhere cancels the hold, not just over the button.
  useEffect(() => {
    if (!holding) return;
    const onRelease = () => cancelHold();
    window.addEventListener("pointerup", onRelease);
    window.addEventListener("pointercancel", onRelease);
    return () => {
      window.removeEventListener("pointerup", onRelease);
      window.removeEventListener("pointercancel", onRelease);
    };
  }, [holding, cancelHold]);

  // After a failed deletion the parent clears `busy`; reset for another try.
  useEffect(() => {
    if (busy) return;
    completedRef.current = false;
    stopAnimation();
    applyProgress(0);
    setHolding(false);
  }, [busy, stopAnimation, applyProgress]);

  // Cancel any in-flight animation on unmount.
  useEffect(() => stopAnimation, [stopAnimation]);

  function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    startHold();
  }

  function isHoldKey(key: string) {
    return key === " " || key === "Enter";
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!isHoldKey(event.key)) return;
    // Stop the native click activation / page scroll a plain press would cause.
    event.preventDefault();
    if (!event.repeat) startHold();
  }

  function handleKeyUp(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!isHoldKey(event.key)) return;
    event.preventDefault();
    cancelHold();
  }

  const label = busy
    ? "Deleting…"
    : holding || progress > 0
      ? "Hold to delete…"
      : "Delete permanently";

  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      aria-label="Delete permanently. Press and hold for two seconds to confirm."
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius: "0.25rem",
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onContextMenu={(event) => {
        if (holding) event.preventDefault();
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "rgba(185, 28, 28, 0.5)",
          transform: `scaleX(${progress})`,
          transformOrigin: "left center",
          pointerEvents: "none",
        }}
      />
      <span style={{ position: "relative" }}>{label}</span>
    </button>
  );
}

interface DeleteAccountButtonProps {
  role: "client" | "specialist";
  className?: string;
}

export function DeleteAccountButton({ role, className }: DeleteAccountButtonProps) {
  const { signOut } = useAuthSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function removeAccount() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        credentials: "same-origin",
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; message?: string }
        | null;
      if (!response.ok || !data?.ok) {
        setError(data?.message ?? "Could not delete this account.");
        setBusy(false);
        return;
      }
      try {
        await signOut();
      } catch {
        /* Session is already gone once the auth user is deleted. */
      }
      afterLogoutNavigation("/");
    } catch {
      setError("Could not reach SMOAC. Try again.");
      setBusy(false);
    }
  }

  if (!confirming) {
    return (
      <button
        type="button"
        className={className}
        onClick={() => setConfirming(true)}
      >
        Delete account
      </button>
    );
  }

  return (
    <div className="trust-delete">
      <p className="trust-delete__copy">
        {role === "specialist"
          ? "This permanently deletes your login and removes your SMOAC listing. Cancel an active plan in billing first if you have one. This cannot be undone."
          : "This permanently deletes your SMOAC login, saved specialists, and inquiries. This cannot be undone."}
      </p>
      {error ? <p className="trust-delete__error">{error}</p> : null}
      <div className="trust-delete__actions">
        <button
          type="button"
          className={className}
          disabled={busy}
          onClick={() => setConfirming(false)}
        >
          Cancel
        </button>
        <HoldToDeleteButton
          className={className}
          busy={busy}
          onHoldComplete={() => void removeAccount()}
        />
      </div>
    </div>
  );
}
