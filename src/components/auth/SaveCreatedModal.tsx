"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { CloseIcon } from "@/components/ui/icons";
import { useAuthSession } from "@/hooks/useAuthSession";
import { clientProfileHeadingName } from "@/lib/profiles/client-profile-form";
import { getTrainerWithOverrides } from "@/lib/specialist-profile-store";

export interface SaveCreatedModalProps {
  open: boolean;
  specialistId: string;
  specialistName?: string;
  /** Close the card. The profile underneath stays put. */
  onDismiss: () => void;
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || "S";
}

/** Welcome plus the saved specialist, shown once after a save-heart account is created. */
export function SaveCreatedModal({
  open,
  specialistId,
  specialistName,
  onDismiss,
}: SaveCreatedModalProps) {
  const { session } = useAuthSession();
  const trainer = open ? getTrainerWithOverrides(specialistId) : undefined;
  const name = specialistName?.trim() || trainer?.name?.trim() || "Specialist";
  const image = trainer?.image?.trim() || trainer?.heroImage?.trim() || "";
  const welcomeName = clientProfileHeadingName({
    firstName: session?.firstName,
    displayName: session?.displayName,
    email: session?.email,
  });
  const initial = welcomeName.charAt(0).toUpperCase();

  useEffect(() => {
    if (!open) return;

    document.body.classList.add("login-gate-open");
    document.documentElement.classList.add("login-gate-open");

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onDismiss();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.classList.remove("login-gate-open");
      document.documentElement.classList.remove("login-gate-open");
    };
  }, [open, onDismiss]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="login-gate" role="presentation">
      <div
        className="login-gate__dialog login-gate__dialog--saved-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-created-welcome save-created-title"
        aria-describedby="save-created-name"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="login-gate__glow" aria-hidden />
        <FastActivateButton
          className="smoac-control login-gate__close"
          aria-label="Close"
          onActivate={onDismiss}
        >
          <CloseIcon className="h-4 w-4" />
        </FastActivateButton>
        <div className="login-gate__content login-gate__content--saved-card">
          {welcomeName ? (
            <div className="login-gate__welcome">
              <span className="login-gate__welcome-avatar" aria-hidden>
                <span>{initial}</span>
              </span>
              <p id="save-created-welcome" className="login-gate__welcome-name">
                Welcome {welcomeName}
              </p>
            </div>
          ) : (
            <p id="save-created-welcome" className="login-gate__welcome-name login-gate__welcome-name--solo">
              Welcome
            </p>
          )}
          <span className="login-gate__saved-rule" aria-hidden />
          <h2 id="save-created-title" className="login-gate__title">
            Specialist saved
          </h2>
          {image ? (
            <img
              className="login-gate__saved-photo"
              src={image}
              alt=""
            />
          ) : (
            <span className="login-gate__saved-photo login-gate__saved-photo--fallback" aria-hidden>
              {initialsFrom(name)}
            </span>
          )}
          <p id="save-created-name" className="login-gate__saved-name">
            {name}
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
