"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { trackSignupStarted } from "@/lib/analytics/meta";
import {
  QuickClientAccountAuthActions,
  QuickClientAccountAuthError,
  QuickClientAccountSigninFields,
  QuickClientAccountSignupFields,
} from "@/components/auth/QuickClientAccountAuthUI";
import { HeaderChromeLink } from "@/components/layout/HeaderChromeLink";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { useAuthSession } from "@/hooks/useAuthSession";
import { AGE_CONFIRMATION_ERROR } from "@/components/legal/LegalAgreementNotice";
import { CLIENT_DASHBOARD_PATH } from "@/lib/auth-routes";
import {
  quickClientSignupPasswordError,
  signInClientForAccount,
  startQuickClientAccount,
} from "@/lib/auth/inquiry-auth";
import {
  getAuthSessionSnapshot,
  setAuthSession,
} from "@/lib/auth-session-store";
import { sendClientWelcomeEmail } from "@/lib/email/send-client-welcome-client";
import { submitSpecialistReview } from "@/lib/reviews/specialist-reviews-client";
import {
  REVIEW_TEXT_MAX,
  REVIEW_TEXT_MIN,
  submitReviewErrorMessage,
  type SpecialistReview,
  type SubmitSpecialistReviewErrorCode,
} from "@/lib/reviews/specialist-review-types";
import { cn } from "@/lib/utils";

const FINISH_ACCOUNT_SETUP_HREF = `${CLIENT_DASHBOARD_PATH}?editProfile=1`;

interface WriteSpecialistReviewFormProps {
  specialistId: string;
  specialistName: string;
  onSubmitted: (review: SpecialistReview) => void;
  /** Hides the confirmation after a successful submit. */
  onDismiss: () => void;
}

type AccountStep = "compose" | "signup" | "signin" | "awaiting_email";

function dismissReviewKeyboard() {
  const field = document.getElementById("smoac-review-text");
  if (field instanceof HTMLElement) field.blur();
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
}

export function WriteSpecialistReviewForm({
  specialistId,
  specialistName,
  onSubmitted,
  onDismiss,
}: WriteSpecialistReviewFormProps) {
  const titleId = useId();
  const { session, isReady, refreshSession } = useAuthSession();
  const [rating, setRating] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [text, setText] = useState("");
  const [submitError, setSubmitError] =
    useState<SubmitSpecialistReviewErrorCode | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [accountStep, setAccountStep] = useState<AccountStep>("compose");
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [ofAge, setOfAge] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [descriptionRejected, setDescriptionRejected] = useState(false);
  const [descriptionShake, setDescriptionShake] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [offerSetup, setOfferSetup] = useState(false);
  const [welcomeSent, setWelcomeSent] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (accountStep !== "signup") return;
    trackSignupStarted("consumer");
  }, [accountStep]);

  const trimmedLength = text.trim().length;
  const canSubmit =
    rating >= 1 &&
    rating <= 5 &&
    trimmedLength >= REVIEW_TEXT_MIN &&
    trimmedLength <= REVIEW_TEXT_MAX &&
    !submitting;

  const openAccountStep = useCallback((mode: "signup" | "signin") => {
    dismissReviewKeyboard();
    setAccountError(null);
    setAccountStep(mode);
  }, []);

  const publishReview = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    const result = await submitSpecialistReview({
      specialistId,
      specialistName,
      rating,
      reviewText: text,
    });

    submittingRef.current = false;
    setSubmitting(false);

    if (!result.ok) {
      if (
        result.error === "not_authenticated" ||
        result.error === "not_client"
      ) {
        openAccountStep("signup");
        return;
      }
      setAccountStep("compose");
      setSubmitError(result.error);
      return;
    }

    onSubmitted(result.review);
    setSubmitted(true);
    setAccountStep("compose");
  }, [
    onSubmitted,
    openAccountStep,
    rating,
    specialistId,
    specialistName,
    text,
  ]);

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current || submitted) return;
    setSubmitError(null);

    if (trimmedLength < REVIEW_TEXT_MIN) {
      setDescriptionRejected(true);
      setDescriptionShake(false);
      window.setTimeout(() => setDescriptionShake(true), 20);
      return;
    }

    if (!canSubmit) return;

    if (isReady && session?.role !== "client") {
      openAccountStep("signup");
      return;
    }

    await refreshSession();
    const current = getAuthSessionSnapshot();
    if (!current || current.role !== "client") {
      openAccountStep("signup");
      return;
    }

    await publishReview();
  }, [
    canSubmit,
    trimmedLength,
    isReady,
    openAccountStep,
    publishReview,
    refreshSession,
    session?.role,
    submitted,
  ]);

  const finishSignedIn = useCallback(
    async (result: {
      created: boolean;
      email: string;
      firstName?: string;
    }) => {
      setAccountError(null);
      setSubmitError(null);
      setOfferSetup(true);
      if (result.created) {
        setWelcomeSent(true);
        void sendClientWelcomeEmail({
          to: result.email,
          firstName: result.firstName,
        });
      }
      await publishReview();
    },
    [publishReview]
  );

  const handleQuickSignup = useCallback(async () => {
    if (submittingRef.current) return;
    if (!ofAge) {
      setAccountError(AGE_CONFIRMATION_ERROR);
      return;
    }
    if (!firstName.trim()) {
      setAccountError("Enter your first name.");
      return;
    }
    const passwordError = quickClientSignupPasswordError(password, confirmPassword);
    if (passwordError) {
      setAccountError(passwordError);
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setAccountError(null);

    const result = await startQuickClientAccount({
      firstName: firstName.trim(),
      email,
      password,
      returnPath: `${window.location.pathname}${window.location.search}`,
      accountSource: "account_menu",
      resumeQuery: "account",
    });

    if (result.ok === "email_sent") {
      submittingRef.current = false;
      setSubmitting(false);
      setAccountStep("awaiting_email");
      return;
    }

    if (!result.ok) {
      submittingRef.current = false;
      setSubmitting(false);
      setAccountError(result.message);
      if (result.code === "existing_account") setAccountStep("signin");
      return;
    }

    setAuthSession(result.session);
    await refreshSession();
    submittingRef.current = false;
    await finishSignedIn({
      created: true,
      email: result.session.email,
      firstName: firstName.trim() || result.session.firstName,
    });
  }, [confirmPassword, email, finishSignedIn, firstName, ofAge, password, refreshSession]);

  const handleAccountSignIn = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setAccountError(null);

    const result = await signInClientForAccount(email, password);
    if (result.ok !== true) {
      submittingRef.current = false;
      setSubmitting(false);
      setAccountError(
        result.ok === "confirm_email"
          ? "Check your email to confirm your account, then return here."
          : result.message
      );
      return;
    }

    setAuthSession(result.session);
    await refreshSession();
    submittingRef.current = false;
    await finishSignedIn({
      created: false,
      email: result.session.email,
      firstName: result.session.firstName,
    });
  }, [email, finishSignedIn, password, refreshSession]);
  const displayStars = hovered || rating;
  const started = rating >= 1 || trimmedLength > 0;
  const submitHint =
    descriptionRejected && trimmedLength < REVIEW_TEXT_MIN
      ? `Write at least ${REVIEW_TEXT_MIN} characters to submit.`
      : !started || canSubmit
        ? null
        : rating < 1
          ? "Select a star rating to continue."
          : `Write at least ${REVIEW_TEXT_MIN} characters to submit.`;
  const accountTitle =
    accountStep === "signin"
      ? "Sign in to post"
      : accountStep === "awaiting_email"
        ? "Check your email"
        : "Last step";

  return (
    <section
      id="smoac-leave-review"
      className="smoac-review-composer"
      aria-labelledby={titleId}
    >
      <header className="review-modal__header">
        <h2 id={titleId} className="review-modal__title">
          {submitted
            ? "Review submitted"
            : accountStep === "compose"
              ? "Add a review"
              : accountTitle}
        </h2>
      </header>

      <div className="review-modal__body">
        {submitted ? (
          <p className="review-modal__success">
            {offerSetup
              ? welcomeSent
                ? "You’re signed in to your SMOAC account. A welcome email is on its way. Finish setting up your profile whenever you’re ready."
                : "You’re signed in to your SMOAC account. Finish setting up your profile whenever you’re ready."
              : "Your review is on this specialist’s profile."}
          </p>
        ) : accountStep === "awaiting_email" ? (
          <p className="review-modal__success">
            Open the sign-in email we sent
            {email.trim() ? ` to ${email.trim()}` : ""}. Your review stays here
            and posts once you’re signed in.
          </p>
        ) : accountStep === "signup" || accountStep === "signin" ? (
          <>
            {accountStep === "signup" ? (
              <QuickClientAccountSignupFields
                variant="inquiry-sheet"
                idPrefix="review-account"
                firstName={firstName}
                email={email}
                password={password}
                confirmPassword={confirmPassword}
                onFirstNameChange={setFirstName}
                onEmailChange={setEmail}
                onPasswordChange={setPassword}
                onConfirmPasswordChange={setConfirmPassword}
                supportText="Your review is ready. Add your email and a password to post it."
                privacyText="You can finish your profile later."
                ofAge={ofAge}
                onOfAgeChange={setOfAge}
              />
            ) : (
              <QuickClientAccountSigninFields
                variant="inquiry-sheet"
                idPrefix="review-account"
                email={email}
                password={password}
                onEmailChange={setEmail}
                onPasswordChange={setPassword}
                supportText="Sign in and we’ll post your review."
              />
            )}
            <QuickClientAccountAuthError
              variant="inquiry-sheet"
              message={accountError}
            />
          </>
        ) : (
          <>
            <div
              className="review-modal__stars"
              role="radiogroup"
              aria-label="Star rating"
            >
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= displayStars;
                return (
                  <FastActivateButton
                    key={value}
                    role="radio"
                    aria-checked={rating === value}
                    aria-label={`${value} star${value === 1 ? "" : "s"}`}
                    className={cn(
                      "smoac-control review-modal__star",
                      active && "review-modal__star--active"
                    )}
                    disabled={submitting}
                    onMouseEnter={() => setHovered(value)}
                    onMouseLeave={() => setHovered(0)}
                    onFocus={() => setHovered(value)}
                    onBlur={() => setHovered(0)}
                    onActivate={() => setRating(value)}
                  >
                    ★
                  </FastActivateButton>
                );
              })}
            </div>

            <label className="review-modal__label" htmlFor="smoac-review-text">
              Your review
            </label>
            <textarea
              id="smoac-review-text"
              className={cn(
                "review-modal__textarea",
                descriptionRejected &&
                  trimmedLength < REVIEW_TEXT_MIN &&
                  "review-modal__textarea--rejected",
                descriptionShake &&
                  trimmedLength < REVIEW_TEXT_MIN &&
                  "review-modal__textarea--shake"
              )}
              placeholder="Share a short description of your experience…"
              value={text}
              maxLength={REVIEW_TEXT_MAX}
              disabled={submitting}
              rows={4}
              aria-invalid={
                descriptionRejected && trimmedLength < REVIEW_TEXT_MIN
              }
              onAnimationEnd={() => setDescriptionShake(false)}
              onChange={(event) => {
                const next = event.target.value;
                setText(next);
                if (next.trim().length >= REVIEW_TEXT_MIN) {
                  setDescriptionRejected(false);
                  setDescriptionShake(false);
                }
              }}
            />

            <div className="review-modal__count-row">
              <span className="review-modal__hint">
                SMOAC Client Review · Submitted by a signed-in SMOAC client
              </span>
              <span
                className={cn(
                  "review-modal__count",
                  trimmedLength > 0 &&
                    trimmedLength < REVIEW_TEXT_MIN &&
                    "review-modal__count--warn"
                )}
              >
                {trimmedLength}/{REVIEW_TEXT_MAX}
              </span>
            </div>

            {submitHint ? (
              <p className="review-modal__submit-hint">{submitHint}</p>
            ) : null}

            {submitError ? (
              <p className="review-modal__error" role="alert">
                {submitReviewErrorMessage({ ok: false, error: submitError })}
              </p>
            ) : null}
          </>
        )}
      </div>

      <footer className="review-modal__footer">
        {submitted ? (
          <>
            <FastActivateButton
              className="smoac-control review-modal__submit"
              onActivate={onDismiss}
            >
              Review submitted
            </FastActivateButton>
            {offerSetup ? (
              <HeaderChromeLink
                href={FINISH_ACCOUNT_SETUP_HREF}
                className="smoac-control review-modal__cancel"
              >
                Finish setting up
              </HeaderChromeLink>
            ) : null}
          </>
        ) : accountStep === "signup" || accountStep === "signin" ? (
          <>
            <QuickClientAccountAuthActions
              variant="inquiry-sheet"
              view={accountStep}
              sending={submitting}
              signupCta="Continue & post review"
              signInCta="Sign in & post review"
              signupDisabled={!ofAge}
              onSignup={() => void handleQuickSignup()}
              onSignIn={() => void handleAccountSignIn()}
              onSwitchToSignin={() => openAccountStep("signin")}
              onSwitchToSignup={() => openAccountStep("signup")}
            />
            <FastActivateButton
              className="smoac-control inquiry-sheet__text-btn"
              disabled={submitting}
              onActivate={() => setAccountStep("compose")}
            >
              Back to review
            </FastActivateButton>
          </>
        ) : accountStep === "awaiting_email" ? (
          <FastActivateButton
            className="smoac-control review-modal__submit review-modal__submit--ready"
            onActivate={() => setAccountStep("compose")}
          >
            Back to review
          </FastActivateButton>
        ) : (
          <FastActivateButton
            className={cn(
              "smoac-control review-modal__submit",
              started && "review-modal__submit--ready",
              descriptionRejected &&
                trimmedLength < REVIEW_TEXT_MIN &&
                "review-modal__submit--rejected",
              descriptionShake &&
                trimmedLength < REVIEW_TEXT_MIN &&
                "review-modal__submit--shake"
            )}
            disabled={!started || submitting}
            onActivate={() => void handleSubmit()}
          >
            {submitting ? "Submitting…" : "Submit Review"}
          </FastActivateButton>
        )}
      </footer>
    </section>
  );
}
