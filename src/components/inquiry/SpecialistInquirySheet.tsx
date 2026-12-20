"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
  type PanInfo,
} from "framer-motion";
import { SmoacSavingOverlay } from "@/components/brand/SmoacSavingMark";
import { InquiryAvatar } from "@/components/inquiry/InquiryAvatar";
import { InquirySentMoment } from "@/components/inquiry/InquirySentMoment";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { HeaderChromeLink } from "@/components/layout/HeaderChromeLink";
import { CheckIcon, CloseIcon, LockIcon, SendIcon } from "@/components/ui/icons";
import {
  QuickClientAccountAuthActions,
  QuickClientAccountAuthError,
  QuickClientAccountSigninFields,
  QuickClientAccountSignupFields,
} from "@/components/auth/QuickClientAccountAuthUI";
import { useAuthSession } from "@/hooks/useAuthSession";
import { useOwnPointerDismiss } from "@/hooks/useFastActivate";
import {
  useCoarsePointer,
  useInquiryAccountKeyboard,
  useInquirySheetScroll,
} from "@/hooks/useInquiryAccountKeyboard";
import { CLIENT_DASHBOARD_PATH } from "@/lib/auth-routes";
import { buildLeaveReviewHref } from "@/lib/reviews/leave-review-href";
import {
  QUICK_CLIENT_PASSWORD_MIN_LENGTH,
  quickClientSignupPasswordError,
  startInquiryQuickAccount,
  signInClientForInquiry,
} from "@/lib/auth/inquiry-auth";
import { setAuthSession } from "@/lib/auth-session-store";
import { isConsultationRequestMessage } from "@/lib/consultation-request";
import { trackInquiryEvent } from "@/lib/inquiry/inquiry-analytics";
import { trackSignupStarted } from "@/lib/analytics/meta";
import {
  draftToSubmitInput,
  submitSpecialistInquiry,
} from "@/lib/inquiry/inquiry-submit";
import {
  DEFAULT_INQUIRY_ACTION,
  INQUIRY_MESSAGE_MAX_LENGTH,
  getInquiryTopicOptions,
  type InquiryTopicId,
} from "@/lib/inquiry-options";
import {
  clearPendingInquiryDraft,
  readPendingInquiryDraft,
  validateInquiryDraft,
  writePendingInquiryDraft,
  type PendingInquiryDraft,
} from "@/lib/pending-inquiry-storage";
import { AGE_CONFIRMATION_ERROR } from "@/components/legal/LegalAgreementNotice";
import { cn } from "@/lib/utils";

const DISMISS_OFFSET_PX = 110;
const DISMISS_VELOCITY = 650;
const KEYBOARD_INSET_PX = 80;
/** Extra sheet color below the visual viewport so the page cannot show above the keys. */
const KEYBOARD_BLEED_PX = 320;

function topicDisplayLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return label;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

function isEditableField(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLSelectElement) return true;
  return target.isContentEditable;
}

function readKeyboardViewport(restingLayout: number): {
  inset: number;
  top: number;
  height: number;
} {
  const viewport = window.visualViewport;
  const height = viewport?.height ?? window.innerHeight;
  const top = viewport?.offsetTop ?? 0;
  const layout = window.innerHeight;
  const inset = Math.max(0, layout - height - top);
  const resting = Math.max(restingLayout, layout);
  /* Layout viewport already ends at the keyboard (interactive-widget).
     A shorter fixed sheet leaves the profile visible above the keys. */
  if (resting - layout > KEYBOARD_INSET_PX && inset <= KEYBOARD_INSET_PX) {
    return { inset: 0, top: 0, height: layout };
  }
  return {
    inset: inset > KEYBOARD_INSET_PX ? inset : 0,
    top,
    height,
  };
}

/** Drop a stuck document scroll. Do not fight the keyboard pan (offsetTop > 0) — that leaves a gap above the keys. */
function pinInquiryPageScroll(): void {
  const offset = window.visualViewport?.offsetTop ?? 0;
  if (offset > 1 || window.scrollY <= 1) return;
  try {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  } catch {
    window.scrollTo(0, 0);
  }
}

type SheetView = "compose" | "signup" | "signin" | "awaiting_email" | "success";

interface SpecialistInquirySheetProps {
  open: boolean;
  onClose: () => void;
  specialistId: string;
  specialistName: string;
  specialistImage?: string;
  specialistProfession?: string;
  profilePath: string;
  offersFreeFirstSession?: boolean;
  /** When opening from the profile claim CTA, pre-check this topic if allowed. */
  preselectTopicId?: string;
}

function emptyDraft(
  specialistId: string,
  specialistName: string,
  profilePath: string
): PendingInquiryDraft {
  const existing = readPendingInquiryDraft();
  if (
    existing &&
    existing.specialistId === specialistId &&
    !isConsultationRequestMessage(existing.message)
  ) {
    return {
      ...existing,
      inquiryAction: DEFAULT_INQUIRY_ACTION,
      specialistName,
      profilePath,
    };
  }
  return {
    specialistId,
    specialistName,
    inquiryAction: DEFAULT_INQUIRY_ACTION,
    inquiryTopics: [],
    message: "",
    profilePath,
    startedAt: new Date().toISOString(),
  };
}

function draftWithAllowedTopics(
  draft: PendingInquiryDraft,
  allowedIds: Set<string>,
  preselectTopicId?: string
): PendingInquiryDraft {
  const inquiryTopics = draft.inquiryTopics.filter((id) => allowedIds.has(id));
  if (
    preselectTopicId &&
    allowedIds.has(preselectTopicId) &&
    !inquiryTopics.includes(preselectTopicId)
  ) {
    inquiryTopics.unshift(preselectTopicId);
  }
  return { ...draft, inquiryTopics };
}

export function SpecialistInquirySheet({
  open,
  onClose,
  specialistId,
  specialistName,
  specialistImage = "",
  specialistProfession = "",
  profilePath,
  offersFreeFirstSession = false,
  preselectTopicId,
}: SpecialistInquirySheetProps) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragControls = useDragControls();
  const reduceMotion = useReducedMotion();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const { session, isSignedIn, refreshSession } = useAuthSession();
  const topicOptions = getInquiryTopicOptions(specialistProfession, {
    offersFreeFirstSession,
  });

  const [view, setView] = useState<SheetView>("compose");
  const [draft, setDraft] = useState<PendingInquiryDraft>(() =>
    emptyDraft(specialistId, specialistName, profilePath)
  );
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const backdropDismiss = useOwnPointerDismiss(() => {
    if (!sending) onClose();
  });
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [ofAge, setOfAge] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMismatchAttempt, setPasswordMismatchAttempt] = useState(0);
  const [syncedOpenKey, setSyncedOpenKey] = useState("");
  const submittingRef = useRef(false);
  const [keyboardViewport, setKeyboardViewport] = useState({
    inset: 0,
    top: 0,
    height: 0,
    cover: 0,
  });
  const keyboardFrameRef = useRef(keyboardViewport);
  keyboardFrameRef.current = keyboardViewport;
  const restingLayoutRef = useRef(0);
  /** iOS is sliding the keyboard down. Leave layout alone until that finishes. */
  const keyboardDismissRef = useRef(false);
  const keyboardObstructionRef = useRef(0);
  const authStepRef = useRef(false);
  const coarsePointer = useCoarsePointer();

  const openKey = open
    ? `${specialistId}:${profilePath}:${preselectTopicId ?? ""}`
    : "";

  if (open && syncedOpenKey !== openKey) {
    setSyncedOpenKey(openKey);
    const next = draftWithAllowedTopics(
      emptyDraft(specialistId, specialistName, profilePath),
      new Set(topicOptions.map((topic) => topic.id)),
      preselectTopicId
    );
    setDraft(next);
    setView("compose");
    setError(null);
    setSending(false);
    trackInquiryEvent("specialist_inquiry_opened", { specialistId });
  } else if (!open && syncedOpenKey) {
    setSyncedOpenKey("");
  }

  const persistDraft = useCallback((next: PendingInquiryDraft) => {
    writePendingInquiryDraft(next);
    setDraft(next);
  }, []);

  useEffect(() => {
    if (!open || view !== "signup") return;
    trackSignupStarted("consumer");
  }, [open, view]);

  /* Persist outside render — localStorage can throw (quota / private mode). */
  useEffect(() => {
    if (!open || !syncedOpenKey) return;
    const stored = readPendingInquiryDraft();
    if (
      stored &&
      stored.specialistId === specialistId &&
      isConsultationRequestMessage(stored.message) &&
      !draft.message.trim() &&
      draft.inquiryTopics.length === 0
    ) {
      if (stored.inquiryAction !== "book_consultation") {
        clearPendingInquiryDraft();
      }
      return;
    }
    writePendingInquiryDraft(draft);
  }, [open, syncedOpenKey, draft, specialistId]);

  useEffect(() => {
    document.body.classList.toggle("inquiry-sheet-open", open);
    document.documentElement.classList.toggle("inquiry-sheet-open", open);
    return () => {
      document.body.classList.remove("inquiry-sheet-open");
      document.documentElement.classList.remove("inquiry-sheet-open");
    };
  }, [open]);

  /*
   * Do not pushState / history.back() while this overlay is open. The
   * specialist profile intercept already owns that history entry; a dummy
   * back() closes the profile and can land on Home / Explore instead of
   * the specialist the user was messaging.
   */
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function scrollFieldAboveFooter(field: HTMLElement) {
      const scroller = field.closest(".inquiry-sheet__body");
      if (!(scroller instanceof HTMLElement)) return;
      const footer = scroller.parentElement?.querySelector(
        ".inquiry-sheet__footer"
      );
      const fieldRect = field.getBoundingClientRect();
      const scrollerRect = scroller.getBoundingClientRect();
      const footerTop =
        footer instanceof HTMLElement
          ? footer.getBoundingClientRect().top
          : scrollerRect.bottom;
      const limitBottom = Math.min(scrollerRect.bottom, footerTop) - 16;
      const limitTop = scrollerRect.top + 12;
      const overflowBottom = fieldRect.bottom - limitBottom;
      const overflowTop = limitTop - fieldRect.top;
      if (overflowBottom > 1) scroller.scrollTop += overflowBottom;
      else if (overflowTop > 1) scroller.scrollTop -= overflowTop;
    }

    /** How much of the screen the keyboard still covers, including resizes-content. */
    function keyboardObstruction(): number {
      const viewport = window.visualViewport;
      const layout = window.innerHeight;
      const resting = Math.max(restingLayoutRef.current, layout);
      const height = viewport?.height ?? layout;
      const top = viewport?.offsetTop ?? 0;
      const overlap = Math.max(0, layout - height - top);
      const shrink = Math.max(0, resting - layout);
      return Math.max(overlap, shrink);
    }

    function releaseKeyboardPin() {
      setKeyboardViewport({ inset: 0, top: 0, height: 0, cover: 0 });
    }

    function syncKeyboardViewport() {
      /* Last step keeps Continue & Send planted. Don't lift the sheet. */
      if (authStepRef.current) {
        if (keyboardFrameRef.current.inset > 0) releaseKeyboardPin();
        return;
      }
      const layout = window.innerHeight;
      if (restingLayoutRef.current === 0) restingLayoutRef.current = layout;
      const keys = keyboardObstruction();
      const previous = keyboardObstructionRef.current;
      const closing =
        keyboardDismissRef.current ||
        (previous > KEYBOARD_INSET_PX && keys < previous - 0.5);
      keyboardObstructionRef.current = keys;

      /* Checkmark dismiss: iOS is already sliding the keys. Updating the
         sheet, scrolling the field, or running a second animation on each
         viewport tick makes that slide stutter. */
      if (closing) {
        keyboardDismissRef.current = keys > 1;
        if (keyboardFrameRef.current.inset > 0) releaseKeyboardPin();
        if (!keyboardDismissRef.current) {
          const active = document.activeElement;
          const editing =
            active instanceof HTMLElement &&
            Boolean(rootRef.current?.contains(active)) &&
            isEditableField(active);
          if (!editing) {
            restingLayoutRef.current = layout;
            document.documentElement.classList.remove("inquiry-keyboard-open");
            document.body.classList.remove("inquiry-keyboard-open");
          }
        }
        return;
      }

      pinInquiryPageScroll();
      const frame = readKeyboardViewport(restingLayoutRef.current);
      if (frame.inset === 0) {
        restingLayoutRef.current = Math.max(restingLayoutRef.current, layout);
      }

      if (frame.inset > 0) {
        setKeyboardViewport((current) => {
          /* Tapping the next field pans offsetTop without resizing the keys.
             Following that pan shifts the whole sheet, then it snaps back. */
          const keyboardSettled = current.inset > KEYBOARD_INSET_PX;
          const insetStable = Math.abs(current.inset - frame.inset) < 24;
          if (keyboardSettled && insetStable) return current;
          return { ...frame, cover: current.cover };
        });
        return;
      }
    }

    let keyboardPaintTimer = 0;
    function paintInquiryKeyboard() {
      document.documentElement.classList.add("inquiry-keyboard-open");
      document.body.classList.add("inquiry-keyboard-open");
    }
    function clearInquiryKeyboard() {
      document.documentElement.classList.remove("inquiry-keyboard-open");
      document.body.classList.remove("inquiry-keyboard-open");
    }
    function fieldStillEditing(): boolean {
      const active = document.activeElement;
      return (
        active instanceof HTMLElement &&
        Boolean(rootRef.current?.contains(active)) &&
        isEditableField(active)
      );
    }
    function focusStaysInSheet(event: FocusEvent): boolean {
      const next = event.relatedTarget;
      return (
        next instanceof HTMLElement &&
        Boolean(rootRef.current?.contains(next)) &&
        isEditableField(next)
      );
    }
    function onFocusIn(event: FocusEvent) {
      if (!isEditableField(event.target)) return;
      if (!rootRef.current?.contains(event.target)) return;
      if (authStepRef.current) return;
      keyboardDismissRef.current = false;
      window.clearTimeout(keyboardPaintTimer);
      paintInquiryKeyboard();
      /* Keyboard is already up — don't scroll the page again for the next field. */
      if (keyboardObstructionRef.current > KEYBOARD_INSET_PX) return;
      const field = event.target;
      /* Move the field once, after the keys have finished rising. */
      keyboardPaintTimer = window.setTimeout(() => {
        if (keyboardDismissRef.current) return;
        pinInquiryPageScroll();
        scrollFieldAboveFooter(field);
      }, 320);
    }
    function onFocusOut(event: FocusEvent) {
      if (!isEditableField(event.target)) return;
      if (!rootRef.current?.contains(event.target)) return;
      if (authStepRef.current) return;
      if (focusStaysInSheet(event)) return;
      window.clearTimeout(keyboardPaintTimer);
      keyboardDismissRef.current = true;
      if (keyboardFrameRef.current.inset > 0) releaseKeyboardPin();
      /* Keep the scrim until the keys have finished their slide. */
      keyboardPaintTimer = window.setTimeout(() => {
        if (fieldStillEditing()) {
          keyboardDismissRef.current = false;
          return;
        }
        keyboardDismissRef.current = false;
        keyboardObstructionRef.current = 0;
        restingLayoutRef.current = window.innerHeight;
        clearInquiryKeyboard();
      }, 400);
    }

    syncKeyboardViewport();
    window.visualViewport?.addEventListener("resize", syncKeyboardViewport);
    window.visualViewport?.addEventListener("scroll", syncKeyboardViewport);
    window.addEventListener("resize", syncKeyboardViewport);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);

    return () => {
      window.clearTimeout(keyboardPaintTimer);
      clearInquiryKeyboard();
      window.visualViewport?.removeEventListener("resize", syncKeyboardViewport);
      window.visualViewport?.removeEventListener("scroll", syncKeyboardViewport);
      window.removeEventListener("resize", syncKeyboardViewport);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [open]);

  useEffect(() => {
    if (open) return;
    restingLayoutRef.current = 0;
    keyboardDismissRef.current = false;
    keyboardObstructionRef.current = 0;
  }, [open]);

  useLayoutEffect(() => {
    if (!open || keyboardViewport.inset <= 0) return;
    const sheet = sheetRef.current;
    const viewport = window.visualViewport;
    if (!sheet || !viewport) return;
    /* visualViewport and getBoundingClientRect share the same origin. */
    const gap = viewport.height - sheet.getBoundingClientRect().bottom;
    if (gap <= 1) return;
    const cover = Math.min(320, keyboardViewport.cover + Math.ceil(gap));
    setKeyboardViewport((current) =>
      current.cover === cover ? current : { ...current, cover }
    );
  }, [open, keyboardViewport]);

  const handleDragEnd = useCallback(
    (_: unknown, info: PanInfo) => {
      if (submittingRef.current) return;
      if (
        info.offset.y > DISMISS_OFFSET_PX ||
        info.velocity.y > DISMISS_VELOCITY
      ) {
        onCloseRef.current();
      }
    },
    []
  );

  const sendInquiry = useCallback(async () => {
    if (submittingRef.current) return;
    const validation = validateInquiryDraft(draft);
    if (!validation.ok) {
      setError(validation.message);
      return;
    }
    if (!session || session.role !== "client") {
      setView("signup");
      trackInquiryEvent("quick_signup_opened", { specialistId });
      return;
    }

    submittingRef.current = true;
    setSending(true);
    setError(null);
    trackInquiryEvent("inquiry_send_clicked", { specialistId });

    const result = await submitSpecialistInquiry(
      draftToSubmitInput(draft, {
        userId: session.userId,
        firstName: session.firstName?.trim() || "Client",
        email: session.email,
        avatarUrl: session.avatarUrl,
      })
    );

    setSending(false);
    submittingRef.current = false;

    if (!result.ok) {
      setError(result.message);
      return;
    }

    clearPendingInquiryDraft();
    setView("success");
  }, [draft, session, specialistId]);

  const handleSendClick = () => {
    void sendInquiry();
  };

  const handleQuickSignup = async () => {
    if (submittingRef.current) return;
    if (!ofAge) {
      setError(AGE_CONFIRMATION_ERROR);
      return;
    }
    if (!firstName.trim()) {
      setError("Enter your first name.");
      return;
    }
    const passwordError = quickClientSignupPasswordError(password, confirmPassword);
    if (passwordError) {
      setError(passwordError);
      if (
        password.trim().length >= QUICK_CLIENT_PASSWORD_MIN_LENGTH &&
        password !== confirmPassword
      ) {
        setPasswordMismatchAttempt((attempt) => attempt + 1);
      }
      return;
    }
    const validation = validateInquiryDraft(draft);
    if (!validation.ok) {
      setError(validation.message);
      setView("compose");
      return;
    }

    submittingRef.current = true;
    setSending(true);
    setError(null);
    writePendingInquiryDraft(draft);

    const result = await startInquiryQuickAccount({
      firstName: firstName.trim(),
      email,
      password,
      returnPath: profilePath,
    });

    if (result.ok === "email_sent") {
      setSending(false);
      submittingRef.current = false;
      setView("awaiting_email");
      return;
    }

    if (!result.ok) {
      setSending(false);
      submittingRef.current = false;
      setError(result.message);
      if (result.code === "existing_account") {
        setView("signin");
      }
      return;
    }

    setAuthSession(result.session);
    trackInquiryEvent("quick_signup_completed", { specialistId });

    const sendResult = await submitSpecialistInquiry(
      draftToSubmitInput(draft, {
        userId: result.session.userId,
        firstName: firstName.trim() || result.session.firstName?.trim() || "Client",
        email: result.session.email,
        avatarUrl: result.session.avatarUrl,
      })
    );

    setSending(false);
    submittingRef.current = false;

    if (!sendResult.ok) {
      setError(sendResult.message);
      return;
    }

    clearPendingInquiryDraft();
    await refreshSession();
    setView("success");
  };

  const handleSignIn = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSending(true);
    setError(null);
    writePendingInquiryDraft(draft);

    const result = await signInClientForInquiry(email, password);
    if (result.ok !== true) {
      setSending(false);
      submittingRef.current = false;
      setError(
        result.ok === "confirm_email"
          ? "Check your email to confirm your account, then return here."
          : result.message
      );
      return;
    }

    setAuthSession(result.session);
    const sendResult = await submitSpecialistInquiry(
      draftToSubmitInput(draft, {
        userId: result.session.userId,
        firstName: result.session.firstName?.trim() || "Client",
        email: result.session.email,
        avatarUrl: result.session.avatarUrl,
      })
    );

    setSending(false);
    submittingRef.current = false;

    if (!sendResult.ok) {
      setError(sendResult.message);
      return;
    }

    clearPendingInquiryDraft();
    await refreshSession();
    setView("success");
  };

  const toggleTopic = (topicId: InquiryTopicId) => {
    const has = draft.inquiryTopics.includes(topicId);
    const inquiryTopics = has
      ? draft.inquiryTopics.filter((id) => id !== topicId)
      : [...draft.inquiryTopics, topicId];
    persistDraft({ ...draft, inquiryTopics });
    trackInquiryEvent("inquiry_topic_selected", { topicId });
  };

  const accountStep = view === "signup" || view === "signin";
  authStepRef.current = accountStep;
  const accountHold = open && accountStep && coarsePointer;
  useInquiryAccountKeyboard(accountHold, rootRef, sheetRef, restingLayoutRef);
  useInquirySheetScroll(open, rootRef);

  useEffect(() => {
    if (!accountHold) return;
    setKeyboardViewport({ inset: 0, top: 0, height: 0, cover: 0 });
    document.documentElement.classList.remove("inquiry-keyboard-open");
    document.body.classList.remove("inquiry-keyboard-open");
  }, [accountHold]);

  if (typeof document === "undefined") return null;

  const sheetTransition = reduceMotion
    ? { duration: 0.16, ease: "easeOut" as const }
    : { type: "spring" as const, damping: 34, stiffness: 420, mass: 0.82 };

  const backdropTransition = reduceMotion
    ? { duration: 0.14 }
    : { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const };

  const messageLen = draft.message.length;
  const keyboardOpen = keyboardViewport.inset > 0 && !accountHold;

  return createPortal(
    <>
    <div className="inquiry-keyboard-scrim" aria-hidden />
    <AnimatePresence>
      {open ? (
        <div
          ref={rootRef}
          className={cn(
            "inquiry-sheet-root",
            accountHold && "inquiry-sheet-root--account-hold",
            keyboardOpen && "inquiry-sheet-root--keyboard"
          )}
          role="presentation"
          style={
            keyboardOpen
              ? ({
                  top: keyboardViewport.top,
                  height:
                    keyboardViewport.height +
                    keyboardViewport.cover +
                    KEYBOARD_BLEED_PX,
                  bottom: "auto",
                  "--inquiry-keyboard-pane": `${Math.round(keyboardViewport.height + keyboardViewport.cover)}px`,
                } as CSSProperties)
              : undefined
          }
        >
          {keyboardOpen ? (
            <div className="inquiry-sheet__keyboard-fill" aria-hidden />
          ) : null}

          <motion.button
            type="button"
            aria-label="Close inquiry"
            className="smoac-control inquiry-sheet__backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={backdropTransition}
            onPointerDown={backdropDismiss.onPointerDown}
            onPointerUp={backdropDismiss.onPointerUp}
            onClick={backdropDismiss.onClick}
          />

          <motion.div
            ref={sheetRef}
            className={cn(
              "inquiry-sheet",
              view === "compose" && "inquiry-sheet--compose",
              accountHold && "inquiry-sheet--account-hold",
              keyboardOpen && "inquiry-sheet--keyboard"
            )}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={sheetTransition}
            style={keyboardOpen || accountHold ? undefined : { height: "auto" }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.55 }}
            onDragEnd={handleDragEnd}
          >
            <div className="inquiry-sheet__chrome">
              <button
                type="button"
                className="inquiry-sheet__handle-hit"
                aria-label="Drag to close"
                onPointerDown={(event) => {
                  if (sending) return;
                  dragControls.start(event);
                }}
              >
                <span className="inquiry-sheet__handle" aria-hidden />
              </button>
              <div
                className={cn(
                  "inquiry-sheet__header",
                  view === "success" && "inquiry-sheet__header--quiet"
                )}
              >
                <div className="inquiry-sheet__heading">
                  {view === "compose" ? (
                    <>
                      <p className="inquiry-sheet__eyebrow">New inquiry</p>
                      <div className="inquiry-sheet__identity">
                        <InquiryAvatar
                          name={specialistName}
                          src={specialistImage}
                          size="md"
                        />
                        <div className="inquiry-sheet__identity-copy">
                          <h2 id={titleId} className="inquiry-sheet__title">
                            {specialistName}
                          </h2>
                          <p className="inquiry-sheet__subtitle">
                            Send a private message to this specialist.
                          </p>
                        </div>
                      </div>
                    </>
                  ) : view === "signup" ? (
                    <div className="inquiry-sheet__identity inquiry-sheet__identity--title">
                      <InquiryAvatar
                        name={specialistName}
                        src={specialistImage}
                        size="md"
                      />
                      <div className="inquiry-sheet__identity-copy">
                        <h2 id={titleId} className="inquiry-sheet__title">
                          Last Step
                          <span className="inquiry-sheet__title-send" aria-hidden>
                            <SendIcon />
                          </span>
                        </h2>
                        <p className="inquiry-sheet__support">
                          {"Your message is ready "}<span className="inquiry-sheet__ready-check" aria-hidden>✓</span>
                        </p>
                      </div>
                    </div>
                  ) : view === "success" ? null : (
                    <h2 id={titleId} className="inquiry-sheet__title">
                      {view === "awaiting_email"
                        ? "Check your email"
                        : "Sign in to send"}
                    </h2>
                  )}
                </div>
                <FastActivateButton
                  onActivate={onClose}
                  className="smoac-control inquiry-sheet__close"
                  aria-label="Close"
                  disabled={sending}
                  data-sheet-initial-focus
                >
                  <CloseIcon className="h-4 w-4" />
                </FastActivateButton>
              </div>
            </div>

            <div className="inquiry-sheet__body">
              {view === "compose" ? (
                <>
                  <div className="inquiry-sheet__section">
                    <p className="inquiry-sheet__section-title">
                      What are you interested in?
                    </p>
                    <p className="inquiry-sheet__section-hint">
                      Select all that apply.
                    </p>
                    <div className="inquiry-sheet__topics">
                      {topicOptions.map((topic) => {
                        const selected = draft.inquiryTopics.includes(topic.id);
                        return (
                          <FastActivateButton
                            key={topic.id}
                            aria-pressed={selected}
                            className={cn(
                              "smoac-control inquiry-sheet__topic",
                              selected && "inquiry-sheet__topic--selected"
                            )}
                            onActivate={() => toggleTopic(topic.id)}
                          >
                            {selected ? (
                              <CheckIcon className="inquiry-sheet__topic-check" />
                            ) : null}
                            {topicDisplayLabel(topic.label)}
                          </FastActivateButton>
                        );
                      })}
                    </div>
                  </div>

                  <div className="inquiry-sheet__section">
                    <label
                      className="inquiry-sheet__section-title"
                      htmlFor="inquiry-message"
                    >
                      Your message
                    </label>
                    <div className="inquiry-sheet__field">
                      <textarea
                        id="inquiry-message"
                        className="inquiry-sheet__textarea"
                        rows={4}
                        maxLength={INQUIRY_MESSAGE_MAX_LENGTH}
                        placeholder="Hi! I’d love to learn more about your training options..."
                        value={draft.message}
                        onChange={(event) =>
                          persistDraft({
                            ...draft,
                            message: event.target.value.slice(
                              0,
                              INQUIRY_MESSAGE_MAX_LENGTH
                            ),
                          })
                        }
                      />
                      <p className="inquiry-sheet__count">
                        {messageLen}/{INQUIRY_MESSAGE_MAX_LENGTH}
                      </p>
                    </div>
                  </div>
                </>
              ) : null}

              {view === "signup" ? (
                <QuickClientAccountSignupFields
                  variant="inquiry-sheet"
                  idPrefix="inquiry"
                  firstName={firstName}
                  email={email}
                  password={password}
                  confirmPassword={confirmPassword}
                  onFirstNameChange={setFirstName}
                  onEmailChange={setEmail}
                  onPasswordChange={setPassword}
                  onConfirmPasswordChange={setConfirmPassword}
                  ofAge={ofAge}
                  onOfAgeChange={setOfAge}
                  passwordMismatchAttempt={passwordMismatchAttempt}
                  supportText={`Enter your email and a password so we can send it to ${specialistName}.`}
                />
              ) : null}

              {view === "signin" ? (
                <QuickClientAccountSigninFields
                  variant="inquiry-sheet"
                  idPrefix="inquiry"
                  email={email}
                  password={password}
                  onEmailChange={setEmail}
                  onPasswordChange={setPassword}
                  supportText={`Sign in and we’ll send your saved message to ${specialistName}.`}
                />
              ) : null}

              {view === "awaiting_email" ? (
                <div className="inquiry-sheet__state">
                  <p className="inquiry-sheet__support">
                    You’re almost done. Open the sign-in email we just sent — your
                    message stays saved and sends automatically.
                  </p>
                  <ol className="inquiry-sheet__steps">
                    <li className="inquiry-sheet__step">
                      <span className="inquiry-sheet__step-num" aria-hidden>
                        1
                      </span>
                      <p className="inquiry-sheet__step-copy">
                        Open the email
                        {email.trim() ? (
                          <>
                            {" "}
                            sent to{" "}
                            <span className="inquiry-sheet__email-chip">
                              {email.trim()}
                            </span>
                          </>
                        ) : (
                          " we sent you"
                        )}
                        .
                      </p>
                    </li>
                    <li className="inquiry-sheet__step">
                      <span className="inquiry-sheet__step-num" aria-hidden>
                        2
                      </span>
                      <p className="inquiry-sheet__step-copy">
                        Tap the <strong>secure sign-in link</strong>.
                      </p>
                    </li>
                    <li className="inquiry-sheet__step">
                      <span className="inquiry-sheet__step-num" aria-hidden>
                        3
                      </span>
                      <p className="inquiry-sheet__step-copy">
                        We’ll send your message to{" "}
                        <strong>{specialistName}</strong> automatically.
                      </p>
                    </li>
                  </ol>
                  <p className="inquiry-sheet__helper">
                    Don’t see it? Check spam or promotions. You can close this and
                    come back anytime — your draft is saved.
                  </p>
                </div>
              ) : null}

              {view === "success" ? (
                <div className="inquiry-sheet__state">
                  <InquirySentMoment
                    clientName={
                      session?.firstName?.trim() ||
                      session?.displayName?.trim() ||
                      "You"
                    }
                    clientImage={session?.avatarUrl}
                    specialistName={specialistName}
                    specialistImage={specialistImage}
                  />
                  <div className="inquiry-sent-copy">
                    <h2 id={titleId} className="inquiry-sent__title">
                      All set!
                    </h2>
                    <p className="inquiry-sent__note">
                      <strong>{specialistName}</strong> has received your message
                      and will respond via email and app inquiries.
                    </p>
                  </div>
                  <HeaderChromeLink
                    href={`${CLIENT_DASHBOARD_PATH}?tab=messages`}
                    className="smoac-control inquiry-sheet__submit"
                    onActivate={onClose}
                  >
                    View messages
                  </HeaderChromeLink>
                  <FastActivateButton
                    className="smoac-control inquiry-sheet__text-btn"
                    onActivate={onClose}
                  >
                    Done
                  </FastActivateButton>
                  <p className="inquiry-sheet__helper inquiry-sheet__helper--tight">
                    After you connect, you’re welcome to leave a review.
                  </p>
                  <HeaderChromeLink
                    href={buildLeaveReviewHref(specialistId)}
                    className="smoac-control inquiry-sheet__secondary-link"
                    onActivate={onClose}
                  >
                    Leave a review later
                  </HeaderChromeLink>
                </div>
              ) : null}

              <QuickClientAccountAuthError variant="inquiry-sheet" message={error} />
            </div>

            {view !== "success" ? (
              <div className="inquiry-sheet__footer">
                {view === "compose" ? (
                  <>
                    <FastActivateButton
                      className="smoac-control inquiry-sheet__submit"
                      disabled={sending}
                      onActivate={handleSendClick}
                    >
                      {sending ? "Sending…" : "Send Inquiry"}
                      {sending ? null : (
                        <span className="inquiry-sheet__submit-arrow" aria-hidden>
                          →
                        </span>
                      )}
                    </FastActivateButton>
                    <p className="inquiry-sheet__privacy">
                      <LockIcon className="inquiry-sheet__privacy-icon" />
                      Your message goes directly to the specialist.
                    </p>
                    {!isSignedIn ? (
                      <p className="inquiry-sheet__helper">
                        Next you’ll add your email and a password — then we send it.
                      </p>
                    ) : null}
                  </>
                ) : null}

                {view === "awaiting_email" ? (
                  <>
                    <FastActivateButton
                      className="smoac-control inquiry-sheet__submit"
                      onActivate={onClose}
                    >
                      Got it — I’ll check my email
                    </FastActivateButton>
                    <p className="inquiry-sheet__helper">
                      After you tap the link, come back to SMOAC and your message
                      sends on its own.
                    </p>
                  </>
                ) : null}

                {view === "signup" || view === "signin" ? (
                  <QuickClientAccountAuthActions
                    variant="inquiry-sheet"
                    view={view}
                    sending={sending}
                    signupCta="Continue & Send"
                    signInCta="Sign in & Send"
                    signupDisabled={!ofAge}
                    onSignup={() => void handleQuickSignup()}
                    onSignIn={() => void handleSignIn()}
                    onSwitchToSignin={() => {
                      trackInquiryEvent("existing_user_signin_selected");
                      setView("signin");
                      setError(null);
                    }}
                    onSwitchToSignup={() => {
                      setView("signup");
                      setError(null);
                    }}
                    onOpenFullLogin={onClose}
                  />
                ) : null}
              </div>
            ) : null}

            {sending ? (
              <SmoacSavingOverlay
                label={
                  view === "signup"
                    ? "Creating your account"
                    : view === "signin"
                      ? "Signing in"
                      : "Sending your message"
                }
              />
            ) : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
    </>,
    document.body
  );
}
