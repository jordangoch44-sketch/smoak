"use client";

import { QuickClientAccountModal } from "@/components/auth/QuickClientAccountModal";
import { CLIENT_DASHBOARD_PATH } from "@/lib/auth-routes";
import { applyPendingSaveAfterLogin } from "@/lib/specialist-saves";
import { useAuthSession } from "@/hooks/useAuthSession";
import type { PendingSaveRecord } from "@/lib/dev-storage-keys";

export interface SaveQuickSignupModalProps {
  open: boolean;
  onClose: () => void;
  specialistId: string;
  specialistName?: string;
  profilePath: string;
  /**
   * Called after the specialist is written to the saved list.
   * `"hold"` keeps this sheet up so it can slide away first.
   */
  onSaved: (record: PendingSaveRecord) => void | "hold";
  /** Play the downward exit before the saved card. */
  exiting?: boolean;
  onExitAnimationEnd?: () => void;
}

export function SaveQuickSignupModal({
  open,
  onClose,
  specialistId,
  specialistName,
  profilePath,
  onSaved,
  exiting = false,
  onExitAnimationEnd,
}: SaveQuickSignupModalProps) {
  const { session } = useAuthSession();
  const isSpecialistSession = session?.role === "specialist";

  async function handleAuthenticated(info: { createdAccount: boolean }) {
    const applied = await applyPendingSaveAfterLogin("client");
    if (applied.kind === "client-saved") {
      const record = applied.record ?? {
        specialistId: applied.specialistId,
        specialistName,
        profilePath,
        actionType: "save_specialist" as const,
        createdAt: new Date().toISOString(),
      };
      const hold = info.createdAccount && onSaved(record) === "hold";
      if (!hold) {
        if (!info.createdAccount) onSaved(record);
        onClose();
      }
      return;
    }
    if (applied.kind === "specialist-blocked") {
      // Leave modal open — surface via toast from caller if needed
      return;
    }
  }

  return (
    <QuickClientAccountModal
      open={open}
      onClose={onClose}
      purpose="save"
      returnPath={CLIENT_DASHBOARD_PATH}
      specialistName={specialistName}
      onAuthenticated={handleAuthenticated}
      signupTitle={
        isSpecialistSession
          ? "Client account required"
          : "Save this specialist"
      }
      signupSupport={
        isSpecialistSession
          ? "You are signed in to a specialist profile. To save favorites, create or log in to a client account."
          : "Save them now. Finish setting up your account later."
      }
      signupCta={
        isSpecialistSession
          ? "Create Client Account"
          : "Save Specialist"
      }
      signInTitle={
        isSpecialistSession
          ? "Log in to a client account"
          : "Log in to save"
      }
      signInSupport={
        isSpecialistSession
          ? "Sign in with a client account to save favorites and view your shortlist."
          : `Sign in to add${specialistName ? ` ${specialistName}` : " this specialist"} to your saved list.`
      }
      signInCta={
        isSpecialistSession
          ? "Log in as Client"
          : "Log in & Save"
      }
      exiting={exiting}
      onExitAnimationEnd={onExitAnimationEnd}
    />
  );
}
