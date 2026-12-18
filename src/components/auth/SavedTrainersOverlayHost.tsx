"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { SaveCreatedModal } from "@/components/auth/SaveCreatedModal";
import { SaveQuickSignupModal } from "@/components/auth/SaveQuickSignupModal";
import { SaveSuccessModal } from "@/components/auth/SaveSuccessModal";
import { CLIENT_DASHBOARD_PATH } from "@/lib/auth-routes";
import {
  pinDocumentScrollTop,
  prepareNavScrollReset,
} from "@/lib/mobile-chrome";
import { isPendingSaveLocked, peekPendingSaveResume } from "@/lib/auth/pending-save-resume";
import { applyPendingSaveAfterLogin } from "@/lib/specialist-saves";
import { subscribeSaveApplied } from "@/lib/save-applied-events";
import {
  peekSaveSignupWelcomePending,
  sendSaveSignupWelcome,
} from "@/lib/email/send-save-signup-welcome-client";
import { armNewProfileChip } from "@/lib/new-profile-chip";
import type { PendingSaveRecord } from "@/lib/dev-storage-keys";
import {
  closeSaveSignupModal,
  getSaveSignupModalServerSnapshot,
  getSaveSignupModalSnapshot,
  subscribeSaveSignupModal,
} from "@/lib/save-signup-modal-store";
import { getActiveClientUserId } from "@/lib/saved-trainers-user";
import {
  getAuthSessionSnapshot,
  subscribeAuthSession,
} from "@/lib/auth-session-store";
import {
  getSavedTrainersErrorServerSnapshot,
  getSavedTrainersErrorSnapshot,
  getSavedTrainersLoadingServerSnapshot,
  getSavedTrainersLoadingSnapshot,
  getSavedTrainersServerSnapshot,
  getSavedTrainersSnapshot,
  subscribeSavedTrainers,
} from "@/lib/saved-trainers-store";

/**
 * Portaled save-auth overlays. Isolated from SavedTrainersProvider children so
 * open/close does not rebuild the homepage tree on the critical close path.
 */
export function SavedTrainersOverlayHost() {
  const router = useRouter();
  const signup = useSyncExternalStore(
    subscribeSaveSignupModal,
    getSaveSignupModalSnapshot,
    getSaveSignupModalServerSnapshot
  );
  const [successOpen, setSuccessOpen] = useState(false);
  const [successName, setSuccessName] = useState<string | undefined>();
  const [signupExiting, setSignupExiting] = useState(false);
  const [celebrate, setCelebrate] = useState<PendingSaveRecord | null>(null);
  const lastConfirmRef = useRef<{ id: string; at: number } | null>(null);
  const celebrateRecordRef = useRef<PendingSaveRecord | null>(null);
  const exitFinishedRef = useRef(false);

  const isClientWithSaves = useSyncExternalStore(
    subscribeAuthSession,
    () => Boolean(getActiveClientUserId(getAuthSessionSnapshot())),
    () => false
  );
  const isSavesLoading = useSyncExternalStore(
    subscribeSavedTrainers,
    getSavedTrainersLoadingSnapshot,
    getSavedTrainersLoadingServerSnapshot
  );
  const savesError = useSyncExternalStore(
    subscribeSavedTrainers,
    getSavedTrainersErrorSnapshot,
    getSavedTrainersErrorServerSnapshot
  );
  void useSyncExternalStore(
    subscribeSavedTrainers,
    getSavedTrainersSnapshot,
    getSavedTrainersServerSnapshot
  );
  const isSavesReady =
    !isClientWithSaves || !isSavesLoading || savesError !== null;

  useEffect(() => {
    if (!isClientWithSaves) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      /* The signup sheet sends the welcome when it closes. This covers a miss. */
      if (getSaveSignupModalSnapshot().open || signupExiting) return;
      const session = getAuthSessionSnapshot();
      const email = session?.email ?? "";
      if (!peekSaveSignupWelcomePending(email)) return;
      void sendSaveSignupWelcome({
        email,
        firstName: session?.firstName,
      });
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isClientWithSaves, signupExiting]);

  const openNewClientProfile = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
    /* The heart is often mid-page. Soft nav would otherwise keep that offset
       and open the new profile at the bottom. */
    prepareNavScrollReset(CLIENT_DASHBOARD_PATH);
    pinDocumentScrollTop(1600);
    if (window.location.pathname !== CLIENT_DASHBOARD_PATH) {
      router.push(CLIENT_DASHBOARD_PATH);
    }
  }, [router]);

  const openCelebration = useCallback(
    (record: PendingSaveRecord) => {
      setCelebrate(record);
      armNewProfileChip();
      const session = getAuthSessionSnapshot();
      void sendSaveSignupWelcome({
        email: session?.email ?? "",
        firstName: session?.firstName,
        specialistName: record.specialistName ?? "",
        specialistId: record.specialistId,
      });
      openNewClientProfile();
    },
    [openNewClientProfile]
  );

  const dismissCelebration = useCallback(() => {
    setCelebrate(null);
    celebrateRecordRef.current = null;
  }, []);

  const finishSignupExit = useCallback(() => {
    if (exitFinishedRef.current) return;
    exitFinishedRef.current = true;
    const record = celebrateRecordRef.current;
    setSignupExiting(false);
    closeSaveSignupModal();
    if (record) openCelebration(record);
  }, [openCelebration]);

  const showSavedConfirmation = useCallback(
    (record: PendingSaveRecord): void | "hold" => {
      const now = Date.now();
      const prev = lastConfirmRef.current;
      const session = getAuthSessionSnapshot();
      const email = session?.email ?? "";
      if (prev && prev.id === record.specialistId && now - prev.at < 5000) {
        if (peekSaveSignupWelcomePending(email)) {
          void sendSaveSignupWelcome({
            email,
            firstName: session?.firstName,
            specialistName: record.specialistName ?? "",
            specialistId: record.specialistId,
          });
        }
        if (celebrateRecordRef.current?.specialistId === record.specialistId) {
          return "hold";
        }
        return;
      }
      lastConfirmRef.current = { id: record.specialistId, at: now };

      if (peekSaveSignupWelcomePending(email)) {
        celebrateRecordRef.current = record;
        armNewProfileChip();
        openNewClientProfile();
        if (getSaveSignupModalSnapshot().open) {
          exitFinishedRef.current = false;
          setSignupExiting(true);
          return "hold";
        }
        openCelebration(record);
        return;
      }

      celebrateRecordRef.current = null;
      closeSaveSignupModal();
      setSuccessName(record.specialistName);
      setSuccessOpen(true);
    },
    [openCelebration, openNewClientProfile]
  );

  useEffect(() => {
    if (!signupExiting) return;
    const reduce =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const timer = window.setTimeout(finishSignupExit, reduce ? 0 : 560);
    return () => window.clearTimeout(timer);
  }, [signupExiting, finishSignupExit]);

  useEffect(() => {
    return subscribeSaveApplied(showSavedConfirmation);
  }, [showSavedConfirmation]);

  useEffect(() => {
    if (!isClientWithSaves || !isSavesReady) return;
    if (typeof window !== "undefined") {
      if (isPendingSaveLocked() || peekPendingSaveResume()) return;
      if (window.location.pathname.startsWith("/complete-account")) return;
    }
    const role = getAuthSessionSnapshot()?.role;
    if (role !== "client") return;
    void (async () => {
      const result = await applyPendingSaveAfterLogin(role);
      if (result.kind !== "client-saved") return;
      showSavedConfirmation(
        result.record ?? {
          specialistId: result.specialistId,
          actionType: "save_specialist",
          createdAt: new Date().toISOString(),
        }
      );
    })();
  }, [isClientWithSaves, isSavesReady, showSavedConfirmation]);

  const handleCloseSignup = useCallback(() => {
    closeSaveSignupModal();
  }, []);

  return (
    <>
      <SaveQuickSignupModal
        open={signup.open}
        onClose={handleCloseSignup}
        specialistId={signup.specialistId}
        specialistName={signup.specialistName}
        profilePath={signup.profilePath || `/trainers/${signup.specialistId}`}
        onSaved={showSavedConfirmation}
        exiting={signupExiting}
        onExitAnimationEnd={finishSignupExit}
      />
      <SaveCreatedModal
        open={celebrate !== null}
        specialistId={celebrate?.specialistId ?? ""}
        specialistName={celebrate?.specialistName}
        onDismiss={dismissCelebration}
      />
      <SaveSuccessModal
        open={successOpen}
        onClose={() => setSuccessOpen(false)}
        specialistName={successName}
      />
    </>
  );
}
