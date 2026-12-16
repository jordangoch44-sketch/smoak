"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SaveCreatedModal } from "@/components/auth/SaveCreatedModal";
import { SaveQuickSignupModal } from "@/components/auth/SaveQuickSignupModal";
import { SaveSuccessModal } from "@/components/auth/SaveSuccessModal";
import { isPendingSaveLocked, peekPendingSaveResume } from "@/lib/auth/pending-save-resume";
import { applyPendingSaveAfterLogin } from "@/lib/specialist-saves";
import { subscribeSaveApplied } from "@/lib/save-applied-events";
import {
  sendSaveSignupWelcome,
  takeSaveSignupWelcomePending,
} from "@/lib/email/send-save-signup-welcome-client";
import { getTrainerWithOverrides } from "@/lib/specialist-profile-store";
import { trainerProfilePath } from "@/lib/trainer-profile-path";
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
const SAVED_CARD_HOLD_MS = 1650;

export function SavedTrainersOverlayHost() {
  const router = useRouter();
  const pathname = usePathname();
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
  const redirectTimerRef = useRef<number | null>(null);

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

  const profilePathFor = useCallback((record: PendingSaveRecord) => {
    const trainer = getTrainerWithOverrides(record.specialistId);
    if (trainer) return trainerProfilePath(trainer);
    return `/trainers/${encodeURIComponent(record.specialistId)}`;
  }, []);

  const goToSavedProfile = useCallback(
    (record: PendingSaveRecord) => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
        redirectTimerRef.current = null;
      }
      setCelebrate(null);
      celebrateRecordRef.current = null;
      const path = profilePathFor(record);
      if (pathname === path) {
        router.refresh();
        return;
      }
      router.push(path);
    },
    [pathname, profilePathFor, router]
  );

  const openCelebration = useCallback(
    (record: PendingSaveRecord) => {
      setCelebrate(record);
      const session = getAuthSessionSnapshot();
      void sendSaveSignupWelcome({
        email: session?.email ?? "",
        firstName: session?.firstName,
        specialistName: record.specialistName ?? "",
        specialistId: record.specialistId,
      });
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
      }
      redirectTimerRef.current = window.setTimeout(() => {
        goToSavedProfile(record);
      }, SAVED_CARD_HOLD_MS);
    },
    [goToSavedProfile]
  );

  const continueCelebration = useCallback(() => {
    const record = celebrateRecordRef.current;
    if (record) goToSavedProfile(record);
  }, [goToSavedProfile]);

  const finishSignupExit = useCallback(() => {
    if (exitFinishedRef.current) return;
    exitFinishedRef.current = true;
    const record = celebrateRecordRef.current;
    setSignupExiting(false);
    closeSaveSignupModal();
    if (record) openCelebration(record);
  }, [openCelebration]);

  const showSavedConfirmation = useCallback(
    (record: PendingSaveRecord): "hold" | "close" => {
      const now = Date.now();
      const prev = lastConfirmRef.current;
      if (prev && prev.id === record.specialistId && now - prev.at < 5000) {
        return celebrateRecordRef.current?.specialistId === record.specialistId
          ? "hold"
          : "close";
      }
      lastConfirmRef.current = { id: record.specialistId, at: now };

      const email = getAuthSessionSnapshot()?.email ?? "";
      if (takeSaveSignupWelcomePending(email)) {
        celebrateRecordRef.current = record;
        if (getSaveSignupModalSnapshot().open) {
          exitFinishedRef.current = false;
          setSignupExiting(true);
          return "hold";
        }
        openCelebration(record);
        return "close";
      }

      celebrateRecordRef.current = null;
      closeSaveSignupModal();
      setSuccessName(record.specialistName);
      setSuccessOpen(true);
      return "close";
    },
    [openCelebration]
  );

  useEffect(() => {
    if (!signupExiting) return;
    const reduce =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const timer = window.setTimeout(finishSignupExit, reduce ? 0 : 560);
    return () => window.clearTimeout(timer);
  }, [signupExiting, finishSignupExit]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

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
        onContinue={continueCelebration}
      />
      <SaveSuccessModal
        open={successOpen}
        onClose={() => setSuccessOpen(false)}
        specialistName={successName}
      />
    </>
  );
}
