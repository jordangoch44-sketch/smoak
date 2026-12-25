"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

const INTERVIEW_SLIDE_EASE = [0.22, 1, 0.36, 1] as const;

const INTERVIEW_TRAIL_HIGHLIGHT_MS = 180;

type InterviewCardMotionCustom = {
  mode: "slide" | "expand";
  direction: number;
  originX: number;
  originY: number;
};

const interviewCardSlide = {
  enter: (custom: InterviewCardMotionCustom) =>
    custom.mode === "expand"
      ? {
          x: 0,
          opacity: 0,
          scale: 0.38,
          transformOrigin: `${custom.originX}px ${custom.originY}px`,
        }
      : {
          x: custom.direction >= 0 ? "100%" : "-100%",
          opacity: 0,
          scale: 1,
        },
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
  },
  exit: (custom: InterviewCardMotionCustom) =>
    custom.mode === "expand"
      ? {
          x: 0,
          opacity: 0,
          scale: 0.96,
          pointerEvents: "none" as const,
        }
      : {
          x: custom.direction >= 0 ? "-100%" : "100%",
          opacity: 0,
          scale: 1,
          pointerEvents: "none" as const,
        },
};
import {
  AGE_CONFIRMATION_ERROR,
  LegalAgreementNotice,
} from "@/components/legal/LegalAgreementNotice";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { useToast } from "@/components/ui/toast";
import { SmoacSavingMark } from "@/components/brand/SmoacSavingMark";
import { useAuthSession } from "@/hooks/useAuthSession";
import { useProfilePhotoCropSession } from "@/hooks/useProfilePhotoCropSession";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { SPECIALIST_ONBOARDING_TOTAL_STEPS } from "@/constants/specialist-onboarding-options";
import { LOGIN_PATH, SPECIALIST_DASHBOARD_PATH } from "@/lib/auth-routes";
import { getAuthSessionSnapshot } from "@/lib/auth-session-store";
import { ApplicationSubmitError } from "@/lib/specialist-application-validation";
import { submitSpecialistApplication } from "@/lib/specialist-application-submit";
import {
  createOnboardingTracker,
  type OnboardingTracker,
} from "@/lib/product-events";
import {
  clearSpecialistOnboardingDraft,
  findSpecialistApplicationByEmail,
  findSpecialistApplicationByUserId,
  loadSpecialistOnboardingDraftRecord,
  mergeRemoteSpecialistOnboardingDraft,
  parseSpecialistOnboardingDraftRecord,
  persistSpecialistOnboardingDraft,
} from "@/lib/specialist-application-storage";
import { CreateAccountPageSkeleton } from "@/components/auth/CreateAccountPageSkeleton";
import {
  normalizeSessionPriceRange,
  parseSessionPrice,
} from "@/lib/session-price";
import { patchAuthSessionAvatarUrl } from "@/lib/profiles/update-profile-avatar";
import {
  getSpecialistOnboardingAuthGaps,
  hasSpecialistCoverPhoto,
  type SpecialistOnboardingStep,
} from "@/lib/specialist-onboarding-validation";
import {
  firstBeatIdForSection,
  canEditSpecialistInterviewBeat,
  getSpecialistInterviewBeatError,
  getSpecialistInterviewResumeBeatId,
  isLastAccountInterviewBeat,
  isSpecialistInterviewBeatRequired,
  listSpecialistInterviewBeats,
  resolveSpecialistInterviewBeatId,
  type SpecialistInterviewBeatId,
} from "@/lib/specialist-onboarding-interview";
import { scrollDocumentToTop } from "@/lib/scroll-document-top";
import { cn } from "@/lib/utils";
import {
  INITIAL_SPECIALIST_ONBOARDING_STATE,
  type SpecialistOnboardingState,
} from "@/types/specialist-application";
import { SpecialistInterviewTrailIcon } from "@/components/auth/specialist/SpecialistInterviewTrailIcon";
import { SpecialistOnboardingSteps } from "@/components/auth/specialist/SpecialistOnboardingSteps";
import {
  abandonUnconfirmedSpecialistSignupClient,
  sendSpecialistEmailVerificationCode,
  verifySpecialistEmailVerificationCode,
} from "@/lib/auth/specialist-email-verify";
import {
  getMarketplaceAuthClient,
  isMarketplaceSupabaseActive,
} from "@/lib/auth/marketplace-auth";
import { saveSpecialistSignupProfile } from "@/lib/profiles/profile-service";
import {
  trackCompleteRegistration,
  trackSignupStarted,
  trackSpecialistProfileCompleted,
} from "@/lib/analytics/meta";
import { persistSignupAttribution } from "@/lib/analytics/persist-signup-attribution";

type OnboardingStep = SpecialistOnboardingStep;

const INTERVIEW_KEYBOARD_CLASS = "specialist-interview-keyboard-open";
const INTERVIEW_KEYBOARD_INSET_PX = 80;

function isInterviewEditableField(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLSelectElement) return true;
  return target.isContentEditable;
}

function readInterviewKeyboardInset(): number {
  const viewport = window.visualViewport;
  const height = viewport?.height ?? window.innerHeight;
  const top = viewport?.offsetTop ?? 0;
  const inset = Math.max(0, window.innerHeight - height - top);
  return inset > INTERVIEW_KEYBOARD_INSET_PX ? inset : 0;
}

function specialistSessionMatchesEmail(email: string): boolean {
  const session = getAuthSessionSnapshot();
  const trimmed = email.trim().toLowerCase();
  return Boolean(
    session &&
      session.role === "specialist" &&
      trimmed.length > 0 &&
      session.email.trim().toLowerCase() === trimmed
  );
}

async function loadRemoteSpecialistOnboardingDraft(userId: string) {
  const supabase = getMarketplaceAuthClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("onboarding_data")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return null;
    return parseSpecialistOnboardingDraftRecord(data.onboarding_data);
  } catch {
    return null;
  }
}

async function persistVerifiedOnboardingProgress(
  state: SpecialistOnboardingState,
  wizardStep: OnboardingStep,
  wizardBeatId: SpecialistInterviewBeatId
) {
  persistSpecialistOnboardingDraft(state, { wizardStep, wizardBeatId });
  if (!isMarketplaceSupabaseActive()) return;
  const session = getAuthSessionSnapshot();
  const supabase = getMarketplaceAuthClient();
  if (!supabase || !session?.userId) return;
  await saveSpecialistSignupProfile(supabase, session.userId, state, {
    wizardStep,
    wizardBeatId,
  });
}

interface SpecialistOnboardingWizardProps {
  onBackToRole: () => void;
}

export function SpecialistOnboardingWizard({
  onBackToRole,
}: SpecialistOnboardingWizardProps) {
  const router = useRouter();
  const { signInWithPassword, refreshSession, isReady } = useAuthSession();
  const { showToast } = useToast();
  const [state, setState] = useState<SpecialistOnboardingState>(
    INITIAL_SPECIALIST_ONBOARDING_STATE
  );
  const [beatId, setBeatId] = useState<SpecialistInterviewBeatId>(
    "professional-type"
  );
  const [draftReady, setDraftReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitProgress, setSubmitProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [awaitingEmailConfirm, setAwaitingEmailConfirm] = useState<string | null>(
    null
  );
  const awaitingEmailConfirmRef = useRef(false);
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [resendingConfirm, setResendingConfirm] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordFieldsError, setPasswordFieldsError] = useState(false);
  const [shakePasswordFields, setShakePasswordFields] = useState(false);
  const [invalidFieldLabels, setInvalidFieldLabels] = useState<string[]>([]);
  const profilePhotoCrop = useProfilePhotoCropSession();
  const pageRef = useRef<HTMLDivElement>(null);
  const verifiedRef = useRef(false);
  const credentialsRef = useRef({ email: "", password: "" });
  const abandonTimerRef = useRef<number | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [ofAge, setOfAge] = useState(false);
  const [stackMotion, setStackMotion] = useState<"forward" | "back">("forward");
  const [cardPhase, setCardPhase] = useState<"idle" | "enter-pop" | "from-back">(
    "idle"
  );
  const [slideDirection, setSlideDirection] = useState(1);
  const [cardMotionMode, setCardMotionMode] = useState<"slide" | "expand">(
    "slide"
  );
  const [expandOrigin, setExpandOrigin] = useState({ x: 0, y: 0 });
  const [highlightBeatId, setHighlightBeatId] =
    useState<SpecialistInterviewBeatId | null>(null);
  const trailHighlightTimerRef = useRef<number | null>(null);
  const onboardingTrackerRef = useRef<OnboardingTracker | null>(null);
  if (!onboardingTrackerRef.current) {
    onboardingTrackerRef.current = createOnboardingTracker("specialist");
  }
  const cardViewportRef = useRef<HTMLDivElement>(null);
  const lastAdvanceAtRef = useRef(0);
  const stateRef = useRef(state);
  const remoteSyncInFlightRef = useRef(false);
  const remoteSyncQueuedRef = useRef(false);
  const holdCompactRef = useRef(false);
  const keyboardOpenRef = useRef(false);
  const cardPhaseRef = useRef(cardPhase);
  const compactReleaseTimerRef = useRef<number | null>(null);
  const scheduleCompactReleaseRef = useRef<() => void>(() => {});
  const reducedMotion = usePrefersReducedMotion();
  cardPhaseRef.current = cardPhase;
  awaitingEmailConfirmRef.current = Boolean(awaitingEmailConfirm);
  stateRef.current = state;

  function flagPasswordFieldsError(message: string) {
    setError(message);
    setPasswordFieldsError(true);
    setShakePasswordFields(true);
  }

  function clearPasswordFieldsError() {
    setPasswordFieldsError(false);
    setError(null);
  }

  const accountAlreadyCreated = specialistSessionMatchesEmail(state.email);
  const needsAgeConfirmation = !accountAlreadyCreated;

  useEffect(() => {
    if (accountAlreadyCreated) return;
    trackSignupStarted("specialist");
  }, [accountAlreadyCreated]);
  const interviewContext = useMemo(
    () => ({
      skipPassword: accountAlreadyCreated,
      serviceType: state.serviceType,
    }),
    [accountAlreadyCreated, state.serviceType]
  );
  const beats = useMemo(
    () => listSpecialistInterviewBeats(interviewContext),
    [interviewContext]
  );
  const beatIndex = Math.max(
    0,
    beats.findIndex((beat) => beat.id === beatId)
  );
  const beat = beats[beatIndex] ?? beats[0];
  const currentBeatId = beat?.id ?? "professional-type";
  const step: OnboardingStep = beat?.section ?? 1;
  const trailBeats = beats.filter((item) => item.id !== currentBeatId);
  const interviewConfirmPassword = confirmPassword || state.password;
  const progressPercent =
    beats.length <= 1
      ? 0
      : Math.round((beatIndex / (beats.length - 1)) * 100);
  const missingFieldOptions = { skipPassword: accountAlreadyCreated };
  verifiedRef.current = Boolean(verifiedEmail || accountAlreadyCreated);
  credentialsRef.current = {
    email: state.email,
    password: state.password,
  };

  useEffect(() => {
    if (beats.some((item) => item.id === beatId)) return;
    const resolved = resolveSpecialistInterviewBeatId(beatId);
    if (resolved && beats.some((item) => item.id === resolved)) {
      setBeatId(resolved);
      return;
    }
    setBeatId(beats[0]?.id ?? "professional-type");
  }, [beats, beatId]);

  useEffect(() => {
    try {
      const local = loadSpecialistOnboardingDraftRecord();
      const session = getAuthSessionSnapshot();
      const localState = local?.state ?? INITIAL_SPECIALIST_ONBOARDING_STATE;
      const merged: SpecialistOnboardingState = {
        ...localState,
        email: localState.email.trim() || session?.email || "",
        fullName: localState.fullName.trim() || session?.firstName?.trim() || "",
      };
      setState(merged);
      setBeatId(
        getSpecialistInterviewResumeBeatId(merged, {
          skipPassword: specialistSessionMatchesEmail(merged.email),
          savedBeatId: local?.wizardBeatId ?? null,
          savedStep: local?.wizardStep ?? null,
        })
      );
      if (specialistSessionMatchesEmail(merged.email)) {
        setVerifiedEmail(merged.email.trim().toLowerCase());
      }
    } finally {
      setDraftReady(true);
    }
  }, []);

  useEffect(() => {
    if (!isReady || !draftReady) return;
    const session = getAuthSessionSnapshot();
    if (
      session?.role !== "specialist" ||
      !session.userId ||
      !isMarketplaceSupabaseActive()
    ) {
      return;
    }

    let cancelled = false;
    void loadRemoteSpecialistOnboardingDraft(session.userId).then((remote) => {
      if (cancelled || !remote?.state) return;
      const remoteState = remote.state;
      const hasProgress = Boolean(
        remoteState.professionalType ||
          remoteState.fullName.trim() ||
          remoteState.displayName.trim() ||
          remoteState.specialties.length > 0 ||
          remoteState.bio.trim()
      );
      if (!hasProgress) return;
      const localDraft = loadSpecialistOnboardingDraftRecord();
      const localState = localDraft?.state ?? stateRef.current;
      const merged = mergeRemoteSpecialistOnboardingDraft(localState, {
        ...remoteState,
        email: remoteState.email.trim() || session.email || localState.email,
        fullName:
          remoteState.fullName.trim() ||
          session.firstName?.trim() ||
          localState.fullName,
      });
      setState(merged);
      const localBeat = resolveSpecialistInterviewBeatId(localDraft?.wizardBeatId);
      const remoteBeat = resolveSpecialistInterviewBeatId(remote.wizardBeatId);
      const beatsForResume = listSpecialistInterviewBeats({
        skipPassword: true,
        serviceType: merged.serviceType,
      });
      const localBeatIndex = localBeat
        ? beatsForResume.findIndex((item) => item.id === localBeat)
        : -1;
      const remoteBeatIndex = remoteBeat
        ? beatsForResume.findIndex((item) => item.id === remoteBeat)
        : -1;
      const savedBeatId =
        localBeatIndex > remoteBeatIndex ? localBeat : remoteBeat ?? localBeat;
      const resumeBeatId = getSpecialistInterviewResumeBeatId(merged, {
        skipPassword: true,
        savedBeatId,
        savedStep:
          localBeatIndex > remoteBeatIndex
            ? localDraft?.wizardStep ?? remote.wizardStep
            : remote.wizardStep ?? localDraft?.wizardStep ?? null,
      });
      setBeatId(resumeBeatId);
      persistSpecialistOnboardingDraft(merged, {
        wizardStep:
          beatsForResume.find((item) => item.id === resumeBeatId)?.section ??
          remote.wizardStep ??
          1,
        wizardBeatId: resumeBeatId,
      });
      setVerifiedEmail(session.email.trim().toLowerCase());
    });
    return () => {
      cancelled = true;
    };
  }, [isReady, draftReady]);

  useEffect(() => {
    if (!draftReady) return;
    persistSpecialistOnboardingDraft(stateRef.current, {
      wizardStep: step,
      wizardBeatId: currentBeatId,
    });
  }, [draftReady, currentBeatId, step]);

  useEffect(() => {
    if (!draftReady) return;
    const handle = window.setTimeout(() => {
      persistSpecialistOnboardingDraft(state, {
        wizardStep: step,
        wizardBeatId: currentBeatId,
      });
    }, 400);
    return () => window.clearTimeout(handle);
  }, [draftReady, state, step, currentBeatId]);

  useEffect(() => {
    function flushDraft() {
      if (!draftReady) return;
      persistSpecialistOnboardingDraft(stateRef.current, {
        wizardStep: step,
        wizardBeatId: currentBeatId,
      });
    }
    window.addEventListener("pagehide", flushDraft);
    document.addEventListener("visibilitychange", flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      document.removeEventListener("visibilitychange", flushDraft);
    };
  }, [draftReady, step, currentBeatId]);

  const flushRemoteProgressSync = useCallback(async () => {
    if (remoteSyncInFlightRef.current) return;
    if (!remoteSyncQueuedRef.current) return;
    if (!specialistSessionMatchesEmail(stateRef.current.email)) return;
    remoteSyncQueuedRef.current = false;
    remoteSyncInFlightRef.current = true;
    try {
      await persistVerifiedOnboardingProgress(
        stateRef.current,
        step,
        currentBeatId
      );
    } finally {
      remoteSyncInFlightRef.current = false;
      if (remoteSyncQueuedRef.current) {
        void flushRemoteProgressSync();
      }
    }
  }, [step, currentBeatId]);

  useEffect(() => {
    if (!draftReady || !accountAlreadyCreated) return;
    remoteSyncQueuedRef.current = true;
    void flushRemoteProgressSync();
  }, [draftReady, accountAlreadyCreated, currentBeatId, step, flushRemoteProgressSync]);

  useEffect(() => {
    if (abandonTimerRef.current) {
      window.clearTimeout(abandonTimerRef.current);
      abandonTimerRef.current = null;
    }

    function abandonUnverifiedProgress() {
      if (verifiedRef.current) return;
      /* Checking Mail for the 6-digit code must not delete the Auth user. */
      if (awaitingEmailConfirmRef.current) return;
      clearSpecialistOnboardingDraft();
      const { email, password } = credentialsRef.current;
      void abandonUnconfirmedSpecialistSignupClient({ email, password });
    }

    return () => {
      if (verifiedRef.current) return;
      if (awaitingEmailConfirmRef.current) return;
      abandonTimerRef.current = window.setTimeout(() => {
        if (window.location.pathname.startsWith("/create-account")) {
          abandonTimerRef.current = null;
          return;
        }
        abandonUnverifiedProgress();
        abandonTimerRef.current = null;
      }, 400);
    };
  }, []);

  useEffect(() => {
    const page = pageRef.current;

    function setKeyboardCompact(active: boolean) {
      document.body.classList.toggle(INTERVIEW_KEYBOARD_CLASS, active);
      keyboardOpenRef.current = active;
      setKeyboardOpen((prev) => (prev === active ? prev : active));
    }

    function keyboardIsOpen() {
      if (readInterviewKeyboardInset() <= 0) return false;
      const active = document.activeElement;
      if (!page || !isInterviewEditableField(active) || !page.contains(active)) {
        return false;
      }
      const rect = active.getBoundingClientRect();
      const viewport = window.visualViewport;
      const visibleBottom =
        (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
      return rect.bottom > visibleBottom - 8;
    }

    function scheduleCompactRelease() {
      if (holdCompactRef.current || cardPhaseRef.current !== "idle") return;
      if (compactReleaseTimerRef.current != null) return;
      compactReleaseTimerRef.current = window.setTimeout(() => {
        compactReleaseTimerRef.current = null;
        if (holdCompactRef.current || cardPhaseRef.current !== "idle") return;
        if (keyboardIsOpen()) {
          setKeyboardCompact(true);
          return;
        }
        setKeyboardCompact(false);
      }, 400);
    }
    scheduleCompactReleaseRef.current = scheduleCompactRelease;

    function syncKeyboard() {
      const active = keyboardIsOpen();
      if (active) {
        if (compactReleaseTimerRef.current != null) {
          window.clearTimeout(compactReleaseTimerRef.current);
          compactReleaseTimerRef.current = null;
        }
        setKeyboardCompact(true);
        return;
      }
      scheduleCompactRelease();
    }

    function textEntryFrom(target: EventTarget | null) {
      if (!(target instanceof Element) || !page?.contains(target)) return null;
      const node =
        target.closest("input, textarea") ??
        target.closest("label")?.querySelector("input, textarea") ??
        null;
      if (node instanceof HTMLTextAreaElement) {
        return node.disabled || node.readOnly ? null : node;
      }
      if (!(node instanceof HTMLInputElement)) return null;
      if (node.disabled || node.readOnly) return null;
      const type = node.type;
      if (
        type === "button" ||
        type === "submit" ||
        type === "checkbox" ||
        type === "radio" ||
        type === "file" ||
        type === "range" ||
        type === "color" ||
        type === "hidden" ||
        type === "reset" ||
        type === "image"
      ) {
        return null;
      }
      return node;
    }

    function releaseLockedFields(focus: boolean) {
      page?.querySelectorAll("[data-smoac-unlock]").forEach((node) => {
        if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)) return;
        node.readOnly = false;
        delete node.dataset.smoacUnlock;
        if (!focus) return;
        if (document.activeElement === node) node.blur();
        try {
          node.focus({ preventScroll: true });
        } catch {
          node.focus();
        }
      });
    }

    function onTouchStart(event: TouchEvent) {
      const field = textEntryFrom(event.target);
      if (!field || document.activeElement === field) return;
      /* Locking an email field hides the keyboard’s address suggestion. */
      if (field instanceof HTMLInputElement && field.type === "email") return;
      /* Readonly at the moment of focus stops iOS from scrolling the page. */
      field.dataset.smoacUnlock = "1";
      field.readOnly = true;
    }

    function onTouchEnd(event: TouchEvent) {
      if (!page?.querySelector("[data-smoac-unlock]")) return;
      event.preventDefault();
      releaseLockedFields(true);
    }

    function onTouchCancel() {
      releaseLockedFields(false);
    }

    function onFocusIn(event: FocusEvent) {
      if (!page?.contains(event.target as Node)) return;
      if (!isInterviewEditableField(event.target)) return;
      window.setTimeout(syncKeyboard, 60);
    }

    function onFocusOut() {
      window.requestAnimationFrame(() => {
        syncKeyboard();
      });
    }

    syncKeyboard();
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", syncKeyboard);
    window.addEventListener("focusin", onFocusIn);
    window.addEventListener("focusout", onFocusOut);
    page?.addEventListener("touchstart", onTouchStart, { capture: true });
    page?.addEventListener("touchend", onTouchEnd, { capture: true, passive: false });
    page?.addEventListener("touchcancel", onTouchCancel, { capture: true });
    return () => {
      viewport?.removeEventListener("resize", syncKeyboard);
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("focusout", onFocusOut);
      page?.removeEventListener("touchstart", onTouchStart, true);
      page?.removeEventListener("touchend", onTouchEnd, true);
      page?.removeEventListener("touchcancel", onTouchCancel, true);
      releaseLockedFields(false);
      if (compactReleaseTimerRef.current != null) {
        window.clearTimeout(compactReleaseTimerRef.current);
        compactReleaseTimerRef.current = null;
      }
      document.body.classList.remove(INTERVIEW_KEYBOARD_CLASS);
    };
  }, []);

  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;
    const fields = [
      ...root.querySelectorAll(
        "input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]), textarea"
      ),
    ];
    fields.forEach((el, index) => {
      if (el instanceof HTMLTextAreaElement) {
        el.enterKeyHint = "enter";
        return;
      }
      if (!(el instanceof HTMLInputElement)) return;
      el.enterKeyHint = index === fields.length - 1 ? "go" : "next";
    });
  }, [currentBeatId]);

  /* Drop the slide transform once the card is resting, or iOS scrolls it on tap. */
  useLayoutEffect(() => {
    const root = pageRef.current;
    root?.querySelectorAll(".interview-card").forEach((card) => {
      card.removeAttribute("data-settled");
    });
    const timer = window.setTimeout(() => {
      const card = pageRef.current?.querySelector(
        ".interview-card-viewport > .interview-card"
      );
      card?.setAttribute("data-settled", "true");
    }, 520);
    return () => window.clearTimeout(timer);
  }, [currentBeatId]);

  /* Product analytics: onboarding start + per-beat views (deduped by the tracker). */
  useEffect(() => {
    if (!draftReady) return;
    const tracker = onboardingTrackerRef.current;
    if (!tracker) return;
    tracker.start();
    tracker.viewStep(currentBeatId, beatIndex);
  }, [draftReady, currentBeatId, beatIndex]);

  /* Each Continue / Back question should land at the heading — not the CTA. */
  useLayoutEffect(() => {
    if (!draftReady || keyboardOpenRef.current) return;
    const run = () => {
      scrollDocumentToTop();
    };
    run();
    const frame = window.requestAnimationFrame(run);
    const retrySoon = window.setTimeout(run, 60);
    const retryAfterPaint = window.setTimeout(run, 360);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(retrySoon);
      window.clearTimeout(retryAfterPaint);
    };
  }, [currentBeatId, draftReady]);

  const goToPendingApplicationPortal = useCallback(async () => {
    const priorAvatar = getAuthSessionSnapshot()?.avatarUrl?.trim() || "";
    try {
      await refreshSession();
    } catch {
      /* Session may already be current — still open the pending portal. */
    }

    const session = getAuthSessionSnapshot();
    const application =
      (session?.userId
        ? findSpecialistApplicationByUserId(session.userId)
        : null) ??
      (session?.email
        ? findSpecialistApplicationByEmail(session.email)
        : null);
    const photoFromApp = application?.media.profilePhotoUrl?.trim() || "";
    const nextAvatar = photoFromApp || priorAvatar;
    if (nextAvatar) {
      patchAuthSessionAvatarUrl(nextAvatar);
    }

    router.replace(`${SPECIALIST_DASHBOARD_PATH}?submitted=1`);
  }, [refreshSession, router]);

  const patchState = useCallback((partial: Partial<SpecialistOnboardingState>) => {
    setState((prev) => {
      if (
        partial.email !== undefined &&
        partial.email.trim().toLowerCase() !== prev.email.trim().toLowerCase()
      ) {
        setVerifiedEmail(null);
        setAwaitingEmailConfirm(null);
        setEmailOtpCode("");
      }
      return {
        ...prev,
        ...partial,
        pricing: partial.pricing
          ? { ...prev.pricing, ...partial.pricing }
          : prev.pricing,
        availability: partial.availability
          ? { ...prev.availability, ...partial.availability }
          : prev.availability,
        social: partial.social ? { ...prev.social, ...partial.social } : prev.social,
        media: partial.media ? { ...prev.media, ...partial.media } : prev.media,
      };
    });
    setError(null);
    setInvalidFieldLabels([]);
  }, []);

  useEffect(() => {
    if (cardPhase !== "enter-pop" && cardPhase !== "from-back") return;
    const timeoutId = window.setTimeout(() => {
      cardPhaseRef.current = "idle";
      setCardPhase("idle");
      holdCompactRef.current = false;
      scheduleCompactReleaseRef.current();
    }, 240);
    return () => window.clearTimeout(timeoutId);
  }, [cardPhase]);

  useEffect(() => {
    return () => {
      if (trailHighlightTimerRef.current != null) {
        window.clearTimeout(trailHighlightTimerRef.current);
      }
    };
  }, []);

  function holdCompactThroughAdvance() {
    if (!keyboardOpenRef.current) return;
    holdCompactRef.current = true;
    if (compactReleaseTimerRef.current != null) {
      window.clearTimeout(compactReleaseTimerRef.current);
      compactReleaseTimerRef.current = null;
    }
  }

  function goToBeat(
    nextId: SpecialistInterviewBeatId,
    motion: "forward" | "back" = "forward",
    options?: {
      expandFrom?: { x: number; y: number };
    }
  ) {
    const resolved = resolveSpecialistInterviewBeatId(nextId) ?? nextId;
    holdCompactThroughAdvance();
    if (resolved === beatId) return;
    if (motion === "forward") {
      onboardingTrackerRef.current?.completeCurrentStep();
    }
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) focused.blur();
    lastAdvanceAtRef.current = performance.now();
    setError(null);
    setInvalidFieldLabels([]);
    setStackMotion(motion);
    setSlideDirection(motion === "back" ? -1 : 1);
    if (options?.expandFrom && !reducedMotion) {
      setCardMotionMode("expand");
      setExpandOrigin(options.expandFrom);
    } else {
      setCardMotionMode("slide");
    }
    if (resolved === "email") {
      setConfirmPassword(stateRef.current.password);
    }
    setBeatId(resolved);
    if (reducedMotion) {
      setCardPhase("idle");
      cardPhaseRef.current = "idle";
      holdCompactRef.current = false;
      scheduleCompactReleaseRef.current();
      return;
    }
    setCardPhase(motion === "back" ? "from-back" : "enter-pop");
  }

  function readTrailExpandOrigin(
    event: { clientX: number; clientY: number }
  ): { x: number; y: number } {
    const viewport = cardViewportRef.current?.getBoundingClientRect();
    if (!viewport) {
      return { x: event.clientX, y: event.clientY };
    }
    return {
      x: event.clientX - viewport.left,
      y: event.clientY - viewport.top,
    };
  }

  function handleTrailEdit(
    nextId: SpecialistInterviewBeatId,
    event: { clientX: number; clientY: number }
  ) {
    if (submitting || isAdvanceLocked() || highlightBeatId) return;
    if (
      !canEditSpecialistInterviewBeat(
        nextId,
        currentBeatId,
        state,
        interviewContext,
        interviewConfirmPassword
      )
    ) {
      return;
    }
    const origin = readTrailExpandOrigin(event);
    const openBeat = () => {
      setHighlightBeatId(null);
      const nextIndex = beats.findIndex((item) => item.id === nextId);
      goToBeat(nextId, nextIndex < beatIndex ? "back" : "forward", {
        expandFrom: origin,
      });
    };
    setHighlightBeatId(nextId);
    if (trailHighlightTimerRef.current != null) {
      window.clearTimeout(trailHighlightTimerRef.current);
    }
    if (reducedMotion) {
      openBeat();
      return;
    }
    trailHighlightTimerRef.current = window.setTimeout(() => {
      trailHighlightTimerRef.current = null;
      openBeat();
    }, INTERVIEW_TRAIL_HIGHLIGHT_MS);
  }

  function isAdvanceLocked(): boolean {
    return performance.now() - lastAdvanceAtRef.current < (reducedMotion ? 90 : 480);
  }

  function goToNextBeat() {
    const next = beats[beatIndex + 1];
    if (!next) return;
    goToBeat(next.id, "forward");
  }

  function handleExit() {
    if (accountAlreadyCreated) {
      router.push("/");
      return;
    }
    onBackToRole();
  }

  function handleBack() {
    if (submitting || isAdvanceLocked()) return;
    holdCompactThroughAdvance();
    if (beatIndex <= 0) {
      handleExit();
      return;
    }
    const previous = beats[beatIndex - 1];
    if (previous) goToBeat(previous.id, "back");
  }

  function handleSkip() {
    if (submitting || isAdvanceLocked() || !beat) return;
    if (isSpecialistInterviewBeatRequired(beat, state, interviewContext)) return;
    goToNextBeat();
  }

  async function verifyEmailBeforeContinue(): Promise<boolean> {
    if (needsAgeConfirmation && !ofAge) {
      setError(AGE_CONFIRMATION_ERROR);
      return false;
    }
    const trimmedEmail = state.email.trim().toLowerCase();
    const firstName = state.fullName.trim().split(/\s+/)[0] ?? "";

    if (
      verifiedEmail &&
      verifiedEmail === trimmedEmail &&
      getAuthSessionSnapshot()?.email?.toLowerCase() === trimmedEmail
    ) {
      return true;
    }

    setSubmitting(true);
    setError(null);

    try {
      if (!isMarketplaceSupabaseActive()) {
        /* Local/dev without Supabase — allow continue after password checks. */
        setVerifiedEmail(trimmedEmail);
        setAwaitingEmailConfirm(null);
        trackCompleteRegistration({
          user_type: "specialist",
          registration_method: "email",
          userId: `dev-${trimmedEmail}`,
        });
        return true;
      }

      const result = await sendSpecialistEmailVerificationCode({
        email: trimmedEmail,
        password: state.password,
        firstName,
      });

      if (!result.ok) {
        setError(result.message);
        return false;
      }

      if (result.alreadyVerified) {
        const signInResult = await signInWithPassword(
          "specialist",
          trimmedEmail,
          state.password
        );
        if (signInResult.ok === false) {
          setError(signInResult.message);
          return false;
        }
        if (signInResult.ok === "confirm_email") {
          setAwaitingEmailConfirm(trimmedEmail);
          setEmailOtpCode("");
          showToast({
            type: "info",
            message: `Enter the code we emailed to ${trimmedEmail}.`,
          });
          return false;
        }
        setVerifiedEmail(trimmedEmail);
        setAwaitingEmailConfirm(null);
        setEmailOtpCode("");
        void persistVerifiedOnboardingProgress(
          state,
          3,
          firstBeatIdForSection(3, interviewContext)
        );
        return true;
      }

      persistSpecialistOnboardingDraft(state, {
        wizardStep: step,
        wizardBeatId: currentBeatId,
      });
      setAwaitingEmailConfirm(trimmedEmail);
      setEmailOtpCode("");
      showToast({
        type: "info",
        message: `We sent a 6-digit code to ${trimmedEmail}. Paste it below to continue.`,
      });
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleContinue() {
    if (submitting || isAdvanceLocked() || !beat) return;
    holdCompactThroughAdvance();

    if (beat.id !== "preview") {
      const beatError = getSpecialistInterviewBeatError(
        beat,
        state,
        interviewContext,
        confirmPassword
      );
      if (beatError) {
        if (
          (beat.id === "email" || beat.id === "password") &&
          /password|match/i.test(beatError)
        ) {
          flagPasswordFieldsError(beatError);
          return;
        }
        setPasswordFieldsError(false);
        if (beat.id === "service-type" || beat.id === "location") {
          setError(null);
          setInvalidFieldLabels(
            beat.id === "service-type" ? ["Service type"] : ["Primary ZIP code"]
          );
        } else {
          setError(beatError);
        }
        return;
      }
      setPasswordFieldsError(false);
      setInvalidFieldLabels([]);
    }

    if (beat.id === "pricing") {
      const min = parseSessionPrice(state.pricing?.oneOnOnePriceMin);
      const max = parseSessionPrice(state.pricing?.oneOnOnePriceMax);
      const range = normalizeSessionPriceRange(min, max);
      if (range.min > 0 && range.max > 0 && min > max) {
        patchState({
          pricing: {
            ...state.pricing,
            oneOnOnePriceMin: String(range.min),
            oneOnOnePriceMax: String(range.max),
            oneOnOnePrice: String(range.max),
          },
        });
      }
    }

    if (beat.id === "preview") {
      void handleSubmitApplication();
      return;
    }

    if (isLastAccountInterviewBeat(beat.id, interviewContext)) {
      if (accountAlreadyCreated) {
        setVerifiedEmail(state.email.trim().toLowerCase());
        goToNextBeat();
        return;
      }
      const verified = await verifyEmailBeforeContinue();
      if (!verified) return;
      goToBeat(firstBeatIdForSection(3, interviewContext));
      return;
    }

    goToNextBeat();
  }

  async function handleVerifyEmailCode(rawCode?: string) {
    if (!awaitingEmailConfirm) return;
    const code = (rawCode ?? emailOtpCode).replace(/\s+/g, "").trim();
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code from your email.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const verified = await verifySpecialistEmailVerificationCode({
        email: awaitingEmailConfirm,
        password: state.password,
        code,
      });
      if (!verified.ok) {
        setError(verified.message);
        return;
      }

      const signInResult = await signInWithPassword(
        "specialist",
        awaitingEmailConfirm,
        state.password
      );
      if (signInResult.ok === false) {
        setError(signInResult.message);
        return;
      }
      if (signInResult.ok === "confirm_email") {
        setError(
          "Email still isn’t verified. Check the code and try again, or resend a new one."
        );
        return;
      }

      setVerifiedEmail(awaitingEmailConfirm.toLowerCase());
      setAwaitingEmailConfirm(null);
      setEmailOtpCode("");
      trackCompleteRegistration({
        user_type: "specialist",
        registration_method: "email",
        userId: signInResult.session.userId,
      });
      void persistSignupAttribution(signInResult.session.userId);
      goToBeat(firstBeatIdForSection(3, interviewContext));
      void persistVerifiedOnboardingProgress(
        state,
        3,
        firstBeatIdForSection(3, interviewContext)
      );
      showToast({
        type: "success",
        message: "Email verified — continue your application.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendConfirmEmail() {
    if (!awaitingEmailConfirm || resendingConfirm) return;
    setResendingConfirm(true);
    setError(null);
    try {
      const firstName = state.fullName.trim().split(/\s+/)[0] ?? "";
      const result = await sendSpecialistEmailVerificationCode({
        email: awaitingEmailConfirm,
        password: state.password,
        firstName,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (result.alreadyVerified) {
        const signInResult = await signInWithPassword(
          "specialist",
          awaitingEmailConfirm,
          state.password
        );
        if (signInResult.ok === true) {
          setVerifiedEmail(awaitingEmailConfirm.toLowerCase());
          setAwaitingEmailConfirm(null);
          setEmailOtpCode("");
          goToBeat(firstBeatIdForSection(3, interviewContext));
          void persistVerifiedOnboardingProgress(
            state,
            3,
            firstBeatIdForSection(3, interviewContext)
          );
          showToast({
            type: "success",
            message: "Email already verified — continue your application.",
          });
          return;
        }
      }
      showToast({
        type: "info",
        message: `New code sent to ${awaitingEmailConfirm}.`,
      });
    } finally {
      setResendingConfirm(false);
    }
  }

  async function handleSubmitApplication() {
    if (submitting) return;

    const authGaps = getSpecialistOnboardingAuthGaps(state, missingFieldOptions);
    if (
      authGaps.length > 0 ||
      (!accountAlreadyCreated && state.password !== confirmPassword)
    ) {
      goToBeat("email");
      if (
        !accountAlreadyCreated &&
        state.password !== confirmPassword &&
        state.password.trim().length >= 8
      ) {
        flagPasswordFieldsError("Passwords do not match.");
      } else if (authGaps.some((g) => g.label.startsWith("Password"))) {
        flagPasswordFieldsError(
          "Create a password (8+ characters) so you can sign in while pending."
        );
      } else {
        setPasswordFieldsError(false);
        setError("Enter a valid email and password so you can sign in.");
      }
      return;
    }

    setSubmitting(true);
    setSubmitProgress(null);
    setError(null);

    try {
      const trimmedEmail = state.email.trim().toLowerCase();
      if (
        !verifiedEmail ||
        verifiedEmail !== trimmedEmail ||
        getAuthSessionSnapshot()?.email?.toLowerCase() !== trimmedEmail
      ) {
        setSubmitting(false);
        goToBeat("email");
        setError("Verify your email with the code we sent before submitting.");
        const gated = await verifyEmailBeforeContinue();
        if (!gated) return;
        setSubmitting(true);
      }

      const existing = getAuthSessionSnapshot();
      let userId = existing?.userId ?? "";

      const alreadyAuthed =
        Boolean(existing) &&
        existing!.role === "specialist" &&
        existing!.email.trim().toLowerCase() === trimmedEmail;

      if (!alreadyAuthed) {
        const signInResult = await signInWithPassword(
          "specialist",
          trimmedEmail,
          state.password
        );
        if (signInResult.ok === false) {
          setError(signInResult.message);
          return;
        }
        if (signInResult.ok === "confirm_email") {
          setAwaitingEmailConfirm(trimmedEmail);
          setEmailOtpCode("");
          setError("Verify your email with the code we sent, then submit again.");
          return;
        }
        userId = signInResult.session.userId;
      }

      if (isMarketplaceSupabaseActive()) {
        const supabase = getMarketplaceAuthClient();
        if (supabase && userId) {
          const profileResult = await saveSpecialistSignupProfile(
            supabase,
            userId,
            state
          );
          if (!profileResult.ok) {
            setError(profileResult.message);
            return;
          }
        }
      }

      const submitResult = await submitSpecialistApplication(state, {
        userId,
        onUploadProgress: setSubmitProgress,
      });

      trackSpecialistProfileCompleted({
        city: state.city,
        zip: state.zipCode,
        userId,
      });
      onboardingTrackerRef.current?.completeCurrentStep();
      onboardingTrackerRef.current?.finish();
      void persistSignupAttribution(userId);

      showToast({
        type: "success",
        message: submitResult.emailSent
          ? "Application submitted — check your email for a welcome note."
          : "Application submitted — you're under review.",
      });

      await goToPendingApplicationPortal();
    } catch (err) {
      const message =
        err instanceof ApplicationSubmitError
          ? err.message
          : err instanceof Error && err.message.trim()
            ? err.message
            : "Something went wrong. Please try again.";

      if (/already approved/i.test(message)) {
        showToast({ type: "info", message });
        router.replace(SPECIALIST_DASHBOARD_PATH);
        return;
      }

      setError(message);
    } finally {
      setSubmitting(false);
      setSubmitProgress(null);
    }
  }

  function continueLabel(): string {
    if (submitting) {
      if (beat?.id === "preview") return "Submitting…";
      if (
        beat &&
        isLastAccountInterviewBeat(beat.id, interviewContext) &&
        !accountAlreadyCreated
      ) {
        return "Verifying email…";
      }
      return "Continue";
    }
    if (beat?.id === "preview") return "Submit Application";
    if (
      beat &&
      isLastAccountInterviewBeat(beat.id, interviewContext) &&
      !accountAlreadyCreated
    ) {
      return "Verify email & continue";
    }
    return "Continue";
  }

  const beatRequired = beat
    ? isSpecialistInterviewBeatRequired(beat, state, interviewContext)
    : true;
  const highlightAgeConfirm =
    needsAgeConfirmation &&
    !ofAge &&
    beat?.id === "photo" &&
    hasSpecialistCoverPhoto(state.media.trainingVideoUrls);
  const verifyingEmail =
    submitting &&
    Boolean(beat) &&
    beat.id !== "preview" &&
    isLastAccountInterviewBeat(beat.id, interviewContext) &&
    !accountAlreadyCreated;

  if (!draftReady || !isReady) {
    return <CreateAccountPageSkeleton />;
  }

  return (
    <>
      <div
        ref={pageRef}
        className={cn(
          "login-page login-page--wizard login-page--specialist-onboarding login-page--interview-flow",
          keyboardOpen && "login-page--interview-keyboard"
        )}
        data-login-role="specialist"
      >
        <div className="login-page__canvas" aria-hidden>
          <div className="wizard-aurora-pool wizard-aurora-pool--primary" />
          <div className="wizard-aurora-pool wizard-aurora-pool--secondary" />
          <div className="atmosphere-mesh wizard-atmosphere-mesh">
            <div className="atmosphere-blob atmosphere-blob--indigo" />
            <div className="atmosphere-blob atmosphere-blob--blue" />
            <div className="atmosphere-blob atmosphere-blob--violet" />
            <div className="atmosphere-blob atmosphere-blob--magenta" />
            <div className="atmosphere-blob atmosphere-blob--pink" />
            <div className="atmosphere-blob atmosphere-blob--core" />
          </div>
          <div className="login-page__card-glow wizard-card-glow" />
          <div className="atmosphere-vignette atmosphere-vignette--soft wizard-vignette" />
          <div className="atmosphere-grain" />
        </div>

        <div className="login-page__shell interview-shell">
          <div className="interview-stage">
          <div className="interview-intro">
            <h1 className="interview-intro__title">
              {accountAlreadyCreated
                ? "Let’s finish your specialist account"
                : "Let’s create your specialist account"}
            </h1>
            <p className="interview-intro__sub">
              {accountAlreadyCreated
                ? "Saved on this device — pick up where you left off."
                : "Just a few quick questions to get started."}
            </p>
          </div>

          <div className="interview-card-viewport" ref={cardViewportRef}>
          <AnimatePresence
            initial={false}
            custom={{
              mode: cardMotionMode,
              direction: slideDirection,
              originX: expandOrigin.x,
              originY: expandOrigin.y,
            }}
            mode="popLayout"
          >
          <motion.form
            key={currentBeatId}
            custom={{
              mode: cardMotionMode,
              direction: slideDirection,
              originX: expandOrigin.x,
              originY: expandOrigin.y,
            }}
            variants={interviewCardSlide}
            initial={reducedMotion ? false : "enter"}
            animate="center"
            exit="exit"
            transition={
              reducedMotion
                ? { duration: 0 }
                : cardMotionMode === "expand"
                  ? { duration: 0.42, ease: INTERVIEW_SLIDE_EASE }
                  : { duration: 0.46, ease: INTERVIEW_SLIDE_EASE }
            }
            className={cn(
              "login-card wizard-card interview-card",
              currentBeatId === "preview" && "interview-card--preview",
              beat &&
                isLastAccountInterviewBeat(beat.id, interviewContext) &&
                !accountAlreadyCreated &&
                "interview-card--account-gate"
            )}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void handleContinue();
            }}
          >
            <div className="interview-card__chrome">
              <div className="interview-card__meta">
                <span
                  className="interview-step-chip interview-step-chip--card"
                  aria-label={`Step ${beatIndex + 1}`}
                >
                  {beatIndex + 1}
                </span>
                <p className="interview-card__count">
                  {progressPercent}% COMPLETE
                </p>
                <span className="interview-card__icon-btn interview-card__icon-btn--spacer" />
              </div>
              <div
                className="interview-progress"
                role="img"
                aria-label={`Section ${step} of ${SPECIALIST_ONBOARDING_TOTAL_STEPS}`}
              >
                {Array.from({ length: SPECIALIST_ONBOARDING_TOTAL_STEPS }, (_, index) => {
                  const section = index + 1;
                  return (
                    <span
                      key={section}
                      className={
                        section < step
                          ? "interview-progress__seg interview-progress__seg--done"
                          : section === step
                            ? "interview-progress__seg interview-progress__seg--current"
                            : "interview-progress__seg"
                      }
                    />
                  );
                })}
              </div>
            </div>

            {beat ? (
              <>
                <h2 className="interview-card__title">
                  {currentBeatId === "email" && accountAlreadyCreated
                    ? "Your sign-in email"
                    : beat.title}
                </h2>
                <p className="interview-card__subtitle">
                  {currentBeatId === "email" && accountAlreadyCreated
                    ? "This email is verified. Continue to finish your application."
                    : beat.subtitle}
                </p>
              </>
            ) : null}

            <div className="interview-card__field">
              <SpecialistOnboardingSteps
                beatId={currentBeatId}
                state={state}
                onPatch={(partial) => {
                  if (partial.password !== undefined) {
                    clearPasswordFieldsError();
                  }
                  patchState(partial);
                }}
                onEditBeat={(nextBeat) => {
                  const nextIndex = beats.findIndex((item) => item.id === nextBeat);
                  goToBeat(nextBeat, nextIndex < beatIndex ? "back" : "forward");
                }}
                profilePhotoCrop={profilePhotoCrop}
                confirmPassword={confirmPassword}
                passwordFieldsError={passwordFieldsError}
                shakePasswordFields={shakePasswordFields}
                hidePasswordFields={accountAlreadyCreated}
                emailLocked={accountAlreadyCreated}
                onPasswordShakeEnd={() => setShakePasswordFields(false)}
                invalidFieldLabels={invalidFieldLabels}
                onConfirmPasswordChange={(value) => {
                  setConfirmPassword(value);
                  clearPasswordFieldsError();
                }}
              />
            </div>

            {error && !passwordFieldsError && invalidFieldLabels.length === 0 ? (
              <p
                className="login-card__message login-card__message--error login-card__message--error-visible"
                role="alert"
              >
                {error}
              </p>
            ) : null}

            <div className="interview-card__footer">
              <div className="interview-card__actions">
                <FastActivateButton
                  type="button"
                  className="interview-back smoac-control"
                  onActivate={handleBack}
                  disabled={submitting}
                  aria-label={
                    beatIndex <= 0
                      ? "Back to account type"
                      : "Back"
                  }
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M15 5 8 12l7 7"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </FastActivateButton>
                <FastActivateButton
                  type="button"
                  className="interview-continue smoac-control"
                  disabled={
                    submitting ||
                    Boolean(
                      needsAgeConfirmation &&
                        beat &&
                        isLastAccountInterviewBeat(beat.id, interviewContext) &&
                        !ofAge
                    )
                  }
                  onPointerDown={holdCompactThroughAdvance}
                  onActivate={() => void handleContinue()}
                >
                  <span>{continueLabel()}</span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M5 12h14M13 6l6 6-6 6"
                      stroke="currentColor"
                      strokeWidth="1.85"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </FastActivateButton>
              </div>
              {accountAlreadyCreated ? null : (
                <p className="interview-signin">
                  <span>Already have an account?</span>
                  <Link href={LOGIN_PATH}>Sign in</Link>
                </p>
              )}
              {!beatRequired ? (
                <FastActivateButton
                  type="button"
                  className="interview-skip"
                  onActivate={handleSkip}
                  disabled={submitting}
                >
                  Skip
                </FastActivateButton>
              ) : null}
              {accountAlreadyCreated ? null : (
                <LegalAgreementNotice
                  className={cn(
                    "interview-legal",
                    highlightAgeConfirm && "interview-legal--awaiting-age"
                  )}
                  ofAge={ofAge}
                  onOfAgeChange={setOfAge}
                />
              )}
            </div>
          </motion.form>
          </AnimatePresence>
          </div>

          {trailBeats.length > 0 ? (
            <ol
              key={`${currentBeatId}-trail`}
              className={cn(
                "interview-trail",
                stackMotion === "back"
                  ? "interview-trail--from-back"
                  : "interview-trail--from-ahead"
              )}
            >
              {trailBeats.map((item, index) => {
                const editable = canEditSpecialistInterviewBeat(
                  item.id,
                  currentBeatId,
                  state,
                  interviewContext,
                  interviewConfirmPassword
                );
                const highlighted = highlightBeatId === item.id;
                const stepNumber =
                  beats.findIndex((beatItem) => beatItem.id === item.id) + 1;
                const copy = (
                  <>
                    <span className="interview-trail__lead">
                      <span className="interview-step-chip" aria-hidden>
                        {stepNumber}
                      </span>
                      <span className="interview-trail__icon">
                        <SpecialistInterviewTrailIcon name={item.trailIcon} />
                      </span>
                    </span>
                    <span className="interview-trail__copy">
                      <span className="interview-trail__title">{item.trailTitle}</span>
                      <span className="interview-trail__hint">{item.trailHint}</span>
                    </span>
                  </>
                );
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "interview-trail__item",
                      `interview-trail__item--${index + 1}`,
                      editable && "interview-trail__item--editable",
                      highlighted && "interview-trail__item--highlight"
                    )}
                  >
                    {editable ? (
                      <button
                        type="button"
                        className="interview-trail__hit"
                        onClick={(event) => handleTrailEdit(item.id, event)}
                        aria-label={`Edit ${item.trailTitle}`}
                      >
                        {copy}
                      </button>
                    ) : (
                      copy
                    )}
                  </li>
                );
              })}
            </ol>
          ) : null}

          <p className="interview-footnote">You can always edit this later.</p>
          </div>
        </div>

        {submitting
          ? createPortal(
              <div
                className="wizard-submitting-overlay"
                role="status"
                aria-live="polite"
                aria-busy="true"
                aria-label={
                  verifyingEmail
                    ? "Verifying email"
                    : "Submitting profile to SMOAC admin"
                }
              >
                <div className="wizard-submitting-overlay__panel">
                  <SmoacSavingMark
                    label={
                      verifyingEmail
                        ? "Verifying your email"
                        : "Submitting profile to SMOAC admin"
                    }
                    progress={verifyingEmail ? null : submitProgress}
                  />
                </div>
              </div>,
              document.body
            )
          : null}
        {awaitingEmailConfirm
          ? createPortal(
              <div
                className="wizard-incomplete-modal wizard-incomplete-modal--email-otp"
                role="dialog"
                aria-modal="true"
                aria-labelledby="wizard-confirm-email-title"
              >
                <div className="wizard-incomplete-modal__backdrop" aria-hidden />
                <div className="wizard-email-otp-panel">
                  <header className="wizard-email-otp-panel__header">
                    <h2
                      id="wizard-confirm-email-title"
                      className="wizard-email-otp-panel__title"
                    >
                      Check your email
                    </h2>
                    <p className="wizard-email-otp-panel__lead">
                      Enter the 6-digit code we sent to{" "}
                      <strong>{awaitingEmailConfirm}</strong>.
                    </p>
                  </header>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    name="specialist-email-otp"
                    className="wizard-email-otp-panel__input"
                    aria-label="6-digit verification code"
                    value={emailOtpCode}
                    onChange={(e) => {
                      const next = e.target.value.replace(/[^\d]/g, "").slice(0, 6);
                      setEmailOtpCode(next);
                      setError(null);
                      if (next.length === 6) {
                        void handleVerifyEmailCode(next);
                      }
                    }}
                    placeholder="000000"
                    maxLength={6}
                    disabled={submitting}
                    autoFocus
                  />
                  {error ? (
                    <p
                      className="wizard-email-otp-panel__error"
                      role="alert"
                    >
                      {error}
                    </p>
                  ) : null}
                  <FastActivateButton
                    type="button"
                    className="login-submit wizard-email-otp-panel__verify"
                    onActivate={() => void handleVerifyEmailCode()}
                    disabled={
                      submitting || emailOtpCode.replace(/\s+/g, "").length !== 6
                    }
                  >
                    {submitting ? "Verifying…" : "Verify"}
                  </FastActivateButton>
                  <p className="wizard-email-otp-panel__links">
                    <FastActivateButton
                      type="button"
                      onActivate={() => void handleResendConfirmEmail()}
                      disabled={resendingConfirm || submitting}
                    >
                      {resendingConfirm ? "Sending…" : "Resend code"}
                    </FastActivateButton>
                    <span aria-hidden>·</span>
                    <FastActivateButton
                      type="button"
                      onActivate={() => {
                        setAwaitingEmailConfirm(null);
                        setEmailOtpCode("");
                        goToBeat("email");
                        setError(null);
                      }}
                      disabled={submitting}
                    >
                      Change email
                    </FastActivateButton>
                  </p>
                </div>
              </div>,
              document.body
            )
          : null}
      </div>

      {profilePhotoCrop.cropModal}
    </>
  );
}
