"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { getTrainerWithOverrides } from "@/lib/specialist-profile-store";

export interface SaveCreatedModalProps {
  open: boolean;
  specialistId: string;
  specialistName?: string;
  /** Opens the specialist profile. */
  onContinue: () => void;
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || "S";
}

/** Square “specialist saved” card shown once, after a save-heart account is created. */
export function SaveCreatedModal({
  open,
  specialistId,
  specialistName,
  onContinue,
}: SaveCreatedModalProps) {
  const trainer = open ? getTrainerWithOverrides(specialistId) : undefined;
  const name = specialistName?.trim() || trainer?.name?.trim() || "Specialist";
  const image = trainer?.image?.trim() || trainer?.heroImage?.trim() || "";

  useEffect(() => {
    if (!open) return;

    document.body.classList.add("login-gate-open");
    document.documentElement.classList.add("login-gate-open");

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onContinue();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.classList.remove("login-gate-open");
      document.documentElement.classList.remove("login-gate-open");
    };
  }, [open, onContinue]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="login-gate" role="presentation" onClick={onContinue}>
      <div
        className="login-gate__dialog login-gate__dialog--saved-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-created-title"
        aria-describedby="save-created-name"
        onClick={onContinue}
      >
        <div className="login-gate__glow" aria-hidden />
        <div className="login-gate__content login-gate__content--saved-card">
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
