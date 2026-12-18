"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { SaveButton } from "@/components/ui/SaveButton";
import { useSaveToast } from "@/contexts/SaveToastContext";
import { SAVE_TOAST_ADDED, SAVE_TOAST_REMOVED } from "@/lib/saved-ui";
import { useAuthSession } from "@/hooks/useAuthSession";
import {
  canSaveSpecialists,
  isLoggedIn,
} from "@/lib/specialist-saves";
import { useSavedTrainers } from "@/hooks/useSavedTrainers";
import { getTrainerWithOverrides } from "@/lib/specialist-profile-store";
import {
  beginLoggedOutSavePreview,
  clearLoggedOutSavePreview,
  getLoggedOutSavePreviewServerSnapshot,
  getLoggedOutSavePreviewSnapshot,
  subscribeLoggedOutSavePreview,
} from "@/lib/logged-out-save-preview";
import {
  getSaveSignupModalSnapshot,
  isSaveSignupReopenBlocked,
  subscribeSaveSignupModal,
} from "@/lib/save-signup-modal-store";

interface SaveTrainerButtonProps {
  trainerId: string;
  className?: string;
  /** Pin to top-right of trainer card (default true) */
  overlay?: boolean;
  /** Optional display name for pending-save / quick-signup copy */
  trainerName?: string;
}

/** Trainer card / profile save control — auth-gated with pending-save workflow */
export function SaveTrainerButton({
  trainerId,
  className,
  overlay = true,
  trainerName,
}: SaveTrainerButtonProps) {
  const { session } = useAuthSession();
  const {
    isSaved,
    isSavesReady,
    isSavesLoading,
    toggleSaved,
    openSaveQuickSignup,
  } = useSavedTrainers();
  const { showToast } = useSaveToast();
  const saved = isSaved(trainerId);
  const heartDisabled = Boolean(session) && isSavesLoading && !isSavesReady;
  const specialistId = trainerId.trim();
  const previewId = useSyncExternalStore(
    subscribeLoggedOutSavePreview,
    getLoggedOutSavePreviewSnapshot,
    getLoggedOutSavePreviewServerSnapshot
  );
  const previewing = previewId === specialistId;
  const savedRef = useRef(saved);
  savedRef.current = saved;

  useEffect(() => {
    if (saved && previewing) {
      clearLoggedOutSavePreview(specialistId);
    }
  }, [saved, previewing, specialistId]);

  useEffect(() => {
    return subscribeSaveSignupModal(() => {
      const modal = getSaveSignupModalSnapshot();
      if (modal.open || modal.specialistId !== specialistId) return;
      if (getLoggedOutSavePreviewSnapshot() !== specialistId) return;
      if (savedRef.current) return;
      clearLoggedOutSavePreview(specialistId);
    });
  }, [specialistId]);

  function openSaveSignup() {
    const name =
      trainerName?.trim() ||
      getTrainerWithOverrides(trainerId)?.name?.trim() ||
      undefined;
    openSaveQuickSignup(trainerId, {
      specialistName: name,
      profilePath:
        typeof window !== "undefined"
          ? window.location.pathname
          : `/trainers/${trainerId}`,
    });
  }

  async function handleToggle() {
    try {
      if (!isLoggedIn(session) || !canSaveSpecialists(session)) {
        if (isSaveSignupReopenBlocked() || getSaveSignupModalSnapshot().open) {
          return;
        }
        beginLoggedOutSavePreview(specialistId, () => {
          if (
            isSaveSignupReopenBlocked() ||
            getSaveSignupModalSnapshot().open
          ) {
            clearLoggedOutSavePreview(specialistId);
            return;
          }
          openSaveSignup();
          const modal = getSaveSignupModalSnapshot();
          if (!modal.open || modal.specialistId !== specialistId) {
            clearLoggedOutSavePreview(specialistId);
          }
        });
        return;
      }

      const result = await toggleSaved(trainerId);
      if (result.ok) {
        showToast(saved ? SAVE_TOAST_REMOVED : SAVE_TOAST_ADDED);
      } else if (result.message) {
        console.error("[save] toggle failed", result.message);
        showToast({ title: result.message, variant: "neutral" });
      }
    } catch (error) {
      console.error("[save] toggle threw", error);
      showToast({
        title: "Couldn't update saved specialists. Please try again.",
        variant: "neutral",
      });
    }
  }

  return (
    <SaveButton
      saved={saved || previewing}
      onToggle={() => void handleToggle()}
      overlay={overlay}
      className={className}
      disabled={heartDisabled || !isSavesReady}
    />
  );
}
