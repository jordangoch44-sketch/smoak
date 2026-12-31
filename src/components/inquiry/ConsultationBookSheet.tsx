"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { SmoacSavingOverlay } from "@/components/brand/SmoacSavingMark";
import { InquiryAvatar } from "@/components/inquiry/InquiryAvatar";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { HeaderChromeLink } from "@/components/layout/HeaderChromeLink";
import {
  CalendarIcon,
  ClockIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  LockIcon,
  PhoneIcon,
  SendIcon,
  UserIcon,
  VirtualFormatIcon,
} from "@/components/ui/icons";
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
import {
  QUICK_CLIENT_PASSWORD_MIN_LENGTH,
  quickClientSignupPasswordError,
  signInClientForInquiry,
  startInquiryQuickAccount,
} from "@/lib/auth/inquiry-auth";
import { setAuthSession } from "@/lib/auth-session-store";
import {
  buildConsultationCalendar,
  composeConsultationRequestBody,
  CONSULTATION_LEAD_TIME_MESSAGE,
  CONSULTATION_TYPES,
  consultationTimesForDay,
  consultationTypeLabel,
  earliestBookableConsultationMonth,
  formatConsultationRequestSentence,
  formatConsultationTime,
  isConsultationDayBookable,
  isConsultationSlotBookable,
  isoDate,
  parseIsoDate,
  shiftConsultationMonth,
  type ConsultationTypeId,
} from "@/lib/consultation-request";
import {
  draftToSubmitInput,
  submitSpecialistInquiry,
} from "@/lib/inquiry/inquiry-submit";
import {
  clearPendingInquiryDraft,
  validateInquiryDraft,
  writePendingInquiryDraft,
  type PendingInquiryDraft,
} from "@/lib/pending-inquiry-storage";
import { AGE_CONFIRMATION_ERROR } from "@/components/legal/LegalAgreementNotice";
import { cn } from "@/lib/utils";
import { trackSignupStarted } from "@/lib/analytics/meta";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"] as const;

function consultationChipDate(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return "";
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

const CONSULTATION_TYPE_ICONS = {
  in_person: UserIcon,
  phone: PhoneIcon,
  zoom_facetime: VirtualFormatIcon,
} as const;

type Step =
  | "type"
  | "day"
  | "confirm"
  | "signup"
  | "signin"
  | "awaiting_email"
  | "success";

interface ConsultationBookSheetProps {
  open: boolean;
  onClose: () => void;
  specialistId: string;
  specialistName: string;
  specialistImage?: string;
}

export function ConsultationBookSheet({
  open,
  onClose,
  specialistId,
  specialistName,
  specialistImage = "",
}: ConsultationBookSheetProps) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const coarsePointer = useCoarsePointer();
  const { session, isSignedIn, refreshSession } = useAuthSession();
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState<Step>("type");
  const [typeId, setTypeId] = useState<ConsultationTypeId | null>(null);
  const [month, setMonth] = useState(() =>
    earliestBookableConsultationMonth(new Date())
  );
  const [dateIso, setDateIso] = useState("");
  const [time, setTime] = useState("");
  const [comment, setComment] = useState("");
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMismatchAttempt, setPasswordMismatchAttempt] = useState(0);
  const [ofAge, setOfAge] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [keyboardPane, setKeyboardPane] = useState(0);
  const [syncedOpenKey, setSyncedOpenKey] = useState("");
  const submittingRef = useRef(false);
  const startedAtRef = useRef("");
  const openKey = open ? specialistId : "";

  if (open && syncedOpenKey !== openKey) {
    const today = new Date();
    startedAtRef.current = today.toISOString();
    setSyncedOpenKey(openKey);
    setStep("type");
    setTypeId(null);
    setMonth(earliestBookableConsultationMonth(today));
    setDateIso("");
    setTime("");
    setComment("");
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setOfAge(false);
    setError(null);
    setSending(false);
    submittingRef.current = false;
  } else if (!open && syncedOpenKey) {
    setSyncedOpenKey("");
  }

  const now = new Date();
  const todayIso = isoDate(now);
  const calendar = buildConsultationCalendar(month);
  const firstBookableMonth = earliestBookableConsultationMonth(now);
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const atFirstMonth =
    month.getFullYear() === firstBookableMonth.getFullYear() &&
    month.getMonth() === firstBookableMonth.getMonth();
  const horizon = new Date(currentYear, currentMonth + 5, 1);
  const dayTimeOptions = dateIso ? consultationTimesForDay(dateIso, now) : [];
  const selectedSlotBookable = Boolean(
    dateIso && time && isConsultationSlotBookable(dateIso, time, now)
  );
  const atLastMonth =
    month.getFullYear() > horizon.getFullYear() ||
    (month.getFullYear() === horizon.getFullYear() &&
      month.getMonth() >= horizon.getMonth());

  const typeChip = typeId ? consultationTypeLabel(typeId) : "";
  const TypeChipIcon = typeId ? CONSULTATION_TYPE_ICONS[typeId] : null;
  const dateChip = dateIso ? consultationChipDate(dateIso) : "";
  const timeChip = time ? formatConsultationTime(time) : "";
  const showChoiceChips = step !== "type" && Boolean(typeChip);
  const showTimeChip = Boolean(timeChip) && step !== "day";

  const requestSentence =
    typeId && dateIso && time
      ? formatConsultationRequestSentence({
          type: typeId,
          date: dateIso,
          time,
          specialistName,
        })
      : "";

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open || step !== "signup") return;
    trackSignupStarted("consumer");
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add("inquiry-sheet-open");
    document.documentElement.classList.add("inquiry-sheet-open");
    return () => {
      document.body.classList.remove("inquiry-sheet-open");
      document.documentElement.classList.remove("inquiry-sheet-open");
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !submittingRef.current) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    function sync() {
      const current = window.visualViewport;
      if (!current) return;
      const inset = Math.max(0, window.innerHeight - current.height - current.offsetTop);
      setKeyboardPane(inset > 80 ? Math.round(current.height) : 0);
    }
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      setKeyboardPane(0);
    };
  }, [open]);

  const closeIfIdle = useCallback(() => {
    if (submittingRef.current) return;
    onClose();
  }, [onClose]);
  const backdropDismiss = useOwnPointerDismiss(closeIfIdle);

  function buildDraft(): PendingInquiryDraft | null {
    if (!typeId || !requestSentence) return null;
    const message = composeConsultationRequestBody({
      type: typeId,
      date: dateIso,
      time,
      specialistName,
      comment,
    });
    if (!message) return null;
    return {
      specialistId,
      specialistName,
      inquiryAction: "book_consultation",
      inquiryTopics: [],
      message,
      profilePath:
        typeof window !== "undefined" && window.location.pathname
          ? window.location.pathname
          : `/trainers/${specialistId}`,
      startedAt: startedAtRef.current || new Date().toISOString(),
    };
  }

  const sendRequest = useCallback(
    async (draft: PendingInquiryDraft) => {
      if (!session || session.role !== "client") {
        setStep("signup");
        return;
      }
      submittingRef.current = true;
      setSending(true);
      setError(null);
      const result = await submitSpecialistInquiry(
        draftToSubmitInput(draft, {
          userId: session.userId,
          firstName: session.firstName?.trim() || "Client",
          email: session.email,
          avatarUrl: session.avatarUrl,
        })
      );
      submittingRef.current = false;
      setSending(false);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      clearPendingInquiryDraft();
      setStep("success");
    },
    [session]
  );

  async function handleSendClick() {
    const draft = buildDraft();
    if (!draft) {
      setError("Choose a consultation type, day, and time.");
      setStep("type");
      return;
    }
    const validation = validateInquiryDraft(draft);
    if (!validation.ok) {
      setError(validation.message);
      setStep("day");
      return;
    }
    writePendingInquiryDraft(draft);
    await sendRequest(draft);
  }

  async function handleQuickSignup() {
    if (submittingRef.current) return;
    const draft = buildDraft();
    if (!draft) return;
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
      setStep("day");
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
      returnPath: draft.profilePath,
    });
    if (result.ok === "email_sent") {
      submittingRef.current = false;
      setSending(false);
      setStep("awaiting_email");
      return;
    }
    if (!result.ok) {
      submittingRef.current = false;
      setSending(false);
      setError(result.message);
      if (result.code === "existing_account") setStep("signin");
      return;
    }
    setAuthSession(result.session);
    const sendResult = await submitSpecialistInquiry(
      draftToSubmitInput(draft, {
        userId: result.session.userId,
        firstName: firstName.trim() || result.session.firstName?.trim() || "Client",
        email: result.session.email,
        avatarUrl: result.session.avatarUrl,
      })
    );
    submittingRef.current = false;
    setSending(false);
    if (!sendResult.ok) {
      setError(sendResult.message);
      return;
    }
    clearPendingInquiryDraft();
    await refreshSession();
    setStep("success");
  }

  async function handleSignIn() {
    if (submittingRef.current) return;
    const draft = buildDraft();
    if (!draft) return;
    const validation = validateInquiryDraft(draft);
    if (!validation.ok) {
      setError(validation.message);
      setStep("day");
      return;
    }
    submittingRef.current = true;
    setSending(true);
    setError(null);
    writePendingInquiryDraft(draft);
    const result = await signInClientForInquiry(email, password);
    if (result.ok !== true) {
      submittingRef.current = false;
      setSending(false);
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
    submittingRef.current = false;
    setSending(false);
    if (!sendResult.ok) {
      setError(sendResult.message);
      return;
    }
    clearPendingInquiryDraft();
    await refreshSession();
    setStep("success");
  }

  function chooseType(next: ConsultationTypeId) {
    setTypeId(next);
    setError(null);
  }

  function chooseTime(next: string) {
    setTime(next);
    setError(null);
  }

  const showAccount = step === "signup" || step === "signin";
  const accountHold = open && showAccount && coarsePointer;
  useInquiryAccountKeyboard(accountHold, rootRef, sheetRef);
  useInquirySheetScroll(open, rootRef);

  if (!mounted) return null;

  const keyboardOpen = keyboardPane > 0 && !accountHold;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div
          ref={rootRef}
          className={cn(
            "inquiry-sheet-root inquiry-sheet-root--center",
            accountHold && "inquiry-sheet-root--account-hold",
            keyboardOpen && "inquiry-sheet-root--keyboard"
          )}
          style={
            keyboardOpen
              ? { ["--inquiry-keyboard-pane" as string]: `${keyboardPane}px` }
              : undefined
          }
        >
          <motion.button
            type="button"
            aria-label="Close consultation request"
            className="smoac-control inquiry-sheet__backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
            onPointerDown={backdropDismiss.onPointerDown}
            onPointerUp={backdropDismiss.onPointerUp}
            onClick={backdropDismiss.onClick}
          />
          <motion.div
            ref={sheetRef}
            className={cn(
              "inquiry-sheet",
              step === "confirm" && "inquiry-sheet--confirm",
              accountHold && "inquiry-sheet--account-hold"
            )}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.32, 0.72, 0, 1] }}
          >
            <div className="inquiry-sheet__chrome">
              <div className="inquiry-sheet__header">
                <div className="inquiry-sheet__heading">
                  <div className="inquiry-sheet__identity inquiry-sheet__identity--title">
                    <InquiryAvatar
                      name={specialistName}
                      src={specialistImage}
                      size="md"
                    />
                    <div className="inquiry-sheet__identity-copy">
                      {step === "type" ||
                      step === "day" ||
                      step === "confirm" ||
                      step === "success" ? (
                        <p className="inquiry-sheet__eyebrow">
                          Consultation request
                        </p>
                      ) : null}
                      <h2
                        id={titleId}
                        className={cn(
                          "inquiry-sheet__title",
                          step === "success" && "inquiry-sheet__title--pending"
                        )}
                      >
                        {step === "type"
                          ? "Type of consultation"
                          : step === "day"
                            ? "Choose a day"
                            : step === "confirm"
                              ? "Send request"
                              : step === "signup"
                                ? "Last Step"
                                : step === "signin"
                                  ? "Sign in to send"
                                  : step === "awaiting_email"
                                    ? "Check your email"
                                    : "Pending Approval from Specialist"}
                        {step === "signup" ? (
                          <span className="inquiry-sheet__title-send" aria-hidden>
                            <SendIcon />
                          </span>
                        ) : null}
                        {step === "success" ? (
                          <span
                            className="inquiry-sheet__title-pending"
                            aria-hidden
                          />
                        ) : null}
                      </h2>
                      {step === "type" ? (
                        <p className="inquiry-sheet__subtitle">
                          How should this consultation happen?
                        </p>
                      ) : null}
                      {step === "day" ? (
                        <p className="inquiry-sheet__subtitle">
                          Choose a time at least 24 hours from now.
                        </p>
                      ) : null}
                      {step === "signup" ? (
                        <p className="inquiry-sheet__support">
                          {"Your request is ready "}
                          <span className="inquiry-sheet__ready-check" aria-hidden>
                            ✓
                          </span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
                <FastActivateButton
                  onActivate={closeIfIdle}
                  className="smoac-control inquiry-sheet__close"
                  aria-label="Close"
                  disabled={sending}
                >
                  <CloseIcon className="h-4 w-4" />
                </FastActivateButton>
              </div>
              {showChoiceChips ? (
                <div className="inquiry-consult__chips">
                  <span className="inquiry-consult__chip">
                    {TypeChipIcon ? (
                      <TypeChipIcon className="inquiry-consult__chip-icon" />
                    ) : null}
                    {typeChip}
                  </span>
                  {dateChip ? (
                    <span className="inquiry-consult__chip">
                      <CalendarIcon className="inquiry-consult__chip-icon" />
                      {dateChip}
                    </span>
                  ) : null}
                  {showTimeChip ? (
                    <span className="inquiry-consult__chip">
                      <ClockIcon className="inquiry-consult__chip-icon" />
                      {timeChip}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {step === "confirm" ? (
                <p className="inquiry-consult__to">
                  to {specialistName.trim() || "this specialist"}, Specialist
                </p>
              ) : null}
            </div>

            <div className="inquiry-sheet__body">
              {step === "confirm" ? (
                <label className="inquiry-consult__comments" htmlFor="consultation-comments">
                  <textarea
                    id="consultation-comments"
                    className="inquiry-sheet__textarea inquiry-consult__comments-input"
                    placeholder="Add additional comments (optional)"
                    value={comment}
                    maxLength={280}
                    rows={3}
                    onChange={(event) => setComment(event.target.value)}
                  />
                </label>
              ) : null}

              {step === "type" ? (
                <div className="inquiry-sheet__topics inquiry-sheet__topics--stack">
                  {CONSULTATION_TYPES.map((type) => {
                    const selected = typeId === type.id;
                    const TypeIcon = CONSULTATION_TYPE_ICONS[type.id];
                    return (
                      <FastActivateButton
                        key={type.id}
                        aria-pressed={selected}
                        className={cn(
                          "smoac-control inquiry-sheet__topic",
                          selected && "inquiry-sheet__topic--selected"
                        )}
                        onActivate={() => chooseType(type.id)}
                      >
                        <TypeIcon className="inquiry-sheet__topic-icon" />
                        {type.label}
                      </FastActivateButton>
                    );
                  })}
                </div>
              ) : null}

              {step === "day" ? (
                <div className="inquiry-calendar">
                  <div className="inquiry-calendar__nav">
                    <FastActivateButton
                      className="smoac-control inquiry-calendar__shift"
                      aria-label="Previous month"
                      disabled={atFirstMonth}
                      onActivate={() =>
                        setMonth((current) => shiftConsultationMonth(current, -1))
                      }
                    >
                      <ChevronLeftIcon className="h-4 w-4" />
                    </FastActivateButton>
                    <p className="inquiry-calendar__label">{calendar.label}</p>
                    <FastActivateButton
                      className="smoac-control inquiry-calendar__shift"
                      aria-label="Next month"
                      disabled={atLastMonth}
                      onActivate={() =>
                        setMonth((current) => shiftConsultationMonth(current, 1))
                      }
                    >
                      <ChevronRightIcon className="h-4 w-4" />
                    </FastActivateButton>
                  </div>
                  <div className="inquiry-calendar__weekdays" aria-hidden>
                    {WEEKDAYS.map((day, index) => (
                      <span key={`${day}-${index}`}>{day}</span>
                    ))}
                  </div>
                  <div className="inquiry-calendar__grid">
                    {calendar.cells.map((cell, index) =>
                      cell ? (
                        <FastActivateButton
                          key={cell.iso}
                          className={cn(
                            "smoac-control inquiry-calendar__day",
                            cell.iso === dateIso && "inquiry-calendar__day--selected",
                            cell.iso === todayIso && "inquiry-calendar__day--today"
                          )}
                          disabled={!isConsultationDayBookable(cell.iso, now)}
                          aria-pressed={cell.iso === dateIso}
                          aria-label={cell.iso}
                          onActivate={() => {
                            setDateIso(cell.iso);
                            if (
                              time &&
                              !isConsultationSlotBookable(cell.iso, time, now)
                            ) {
                              setTime("");
                            }
                            setError(null);
                          }}
                        >
                          {cell.day}
                        </FastActivateButton>
                      ) : (
                        <span key={`empty-${index}`} />
                      )
                    )}
                  </div>
                  {dateIso ? (
                    <label className="inquiry-calendar__time" htmlFor="consultation-time">
                      <span className="inquiry-sheet__section-title">Choose a time</span>
                      <select
                        id="consultation-time"
                        className="inquiry-sheet__input"
                        value={time}
                        onChange={(event) => chooseTime(event.target.value)}
                      >
                        <option value="">Choose a time</option>
                        {dayTimeOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
              ) : null}

              {step === "signup" ? (
                <QuickClientAccountSignupFields
                  variant="inquiry-sheet"
                  idPrefix="consultation"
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

              {step === "signin" ? (
                <QuickClientAccountSigninFields
                  variant="inquiry-sheet"
                  idPrefix="consultation"
                  email={email}
                  password={password}
                  onEmailChange={setEmail}
                  onPasswordChange={setPassword}
                  supportText={`Sign in and we’ll send your saved request to ${specialistName}.`}
                />
              ) : null}

              {step === "awaiting_email" ? (
                <div className="inquiry-sheet__state">
                  <p className="inquiry-sheet__support">
                    You’re almost done. Open the sign-in email we just sent — your
                    consultation request stays saved and sends automatically.
                  </p>
                </div>
              ) : null}

              {step === "success" ? (
                <div className="inquiry-sheet__state">
                  <p className="inquiry-sheet__success">
                    Your consultation request was sent to {specialistName}. It is
                    waiting for their approval.
                  </p>
                  <p className="inquiry-sheet__support">
                    You’ll get a message when they approve, deny, or propose
                    another time.
                  </p>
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
                </div>
              ) : null}

              <QuickClientAccountAuthError variant="inquiry-sheet" message={error} />
            </div>

            {step !== "success" ? (
              <div className="inquiry-sheet__footer">
                {step === "type" ? (
                  <FastActivateButton
                    className="smoac-control inquiry-sheet__submit inquiry-sheet__submit--wait"
                    disabled={!typeId}
                    onActivate={() => {
                      if (!typeId) return;
                      setError(null);
                      setStep("day");
                    }}
                  >
                    Next
                  </FastActivateButton>
                ) : null}

                {step === "day" && selectedSlotBookable ? (
                  <FastActivateButton
                    className="smoac-control inquiry-sheet__submit"
                    onActivate={() => {
                      if (!isConsultationSlotBookable(dateIso, time)) {
                        setError(CONSULTATION_LEAD_TIME_MESSAGE);
                        setTime("");
                        return;
                      }
                      setError(null);
                      setStep("confirm");
                    }}
                  >
                    Finish
                  </FastActivateButton>
                ) : null}

                {step === "confirm" ? (
                  <>
                    <FastActivateButton
                      className="smoac-control inquiry-sheet__submit"
                      disabled={sending || !requestSentence}
                      onActivate={() => {
                        void handleSendClick();
                      }}
                    >
                      {sending ? "Sending…" : "Send request"}
                      {sending ? null : (
                        <span className="inquiry-sheet__submit-arrow" aria-hidden>
                          →
                        </span>
                      )}
                    </FastActivateButton>
                    <p className="inquiry-sheet__privacy">
                      <LockIcon className="inquiry-sheet__privacy-icon" />
                      Your request goes directly to the specialist.
                    </p>
                    {!isSignedIn ? (
                      <p className="inquiry-sheet__helper">
                        Next you’ll add your email and a password — then we send it.
                      </p>
                    ) : null}
                  </>
                ) : null}

                {step === "awaiting_email" ? (
                  <FastActivateButton
                    className="smoac-control inquiry-sheet__submit"
                    onActivate={onClose}
                  >
                    Got it — I’ll check my email
                  </FastActivateButton>
                ) : null}

                {showAccount ? (
                  <QuickClientAccountAuthActions
                    variant="inquiry-sheet"
                    view={step}
                    sending={sending}
                    signupCta="Continue & Send"
                    signInCta="Sign in & Send"
                    signupDisabled={!ofAge}
                    onSignup={() => void handleQuickSignup()}
                    onSignIn={() => void handleSignIn()}
                    onSwitchToSignin={() => {
                      setStep("signin");
                      setError(null);
                    }}
                    onSwitchToSignup={() => {
                      setStep("signup");
                      setError(null);
                    }}
                    onOpenFullLogin={onClose}
                  />
                ) : null}

                {step === "day" ||
                step === "confirm" ||
                step === "signup" ||
                step === "signin" ? (
                  <FastActivateButton
                    className="smoac-control inquiry-sheet__text-btn"
                    disabled={sending}
                    onActivate={() => {
                      setError(null);
                      setStep(
                        step === "confirm"
                          ? "day"
                          : step === "day"
                            ? "type"
                            : "confirm"
                      );
                    }}
                  >
                    Back
                  </FastActivateButton>
                ) : null}
              </div>
            ) : null}

            {sending ? (
              <SmoacSavingOverlay
                label={
                  step === "signup"
                    ? "Creating your account"
                    : step === "signin"
                      ? "Signing in"
                      : "Sending your request"
                }
              />
            ) : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
