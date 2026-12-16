"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { HeaderChromeLink } from "@/components/layout/HeaderChromeLink";
import { LegalAgreementNotice } from "@/components/legal/LegalAgreementNotice";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { LOGIN_PATH } from "@/lib/auth-routes";
import { cn } from "@/lib/utils";

export type QuickClientAccountAuthVariant = "login-gate" | "inquiry-sheet";

type AuthClasses = {
  form: string | null;
  label: string;
  input: string;
  helper: string;
  support: string;
  privacy: string;
  error: string;
  actions: string;
  primaryBtn: string;
  ghostBtn: string;
  linkBtn: string;
};

function authClasses(variant: QuickClientAccountAuthVariant): AuthClasses {
  if (variant === "login-gate") {
    return {
      form: "login-gate__form",
      label: "login-gate__label",
      input: "login-gate__input",
      helper: "login-gate__helper",
      support: "login-gate__body",
      privacy: "login-gate__helper",
      error: "login-gate__error",
      actions: "login-gate__actions",
      primaryBtn: "smoac-control login-gate__btn login-gate__btn--aurora",
      ghostBtn: "smoac-control login-gate__btn login-gate__btn--ghost",
      linkBtn: "login-gate__btn login-gate__btn--ghost",
    };
  }

  return {
    form: null,
    label: "inquiry-sheet__label",
    input: "inquiry-sheet__input",
    helper: "inquiry-sheet__helper",
    support: "inquiry-sheet__support",
    privacy: "inquiry-sheet__privacy",
    error: "inquiry-sheet__error",
    actions: "inquiry-sheet__footer",
    primaryBtn: "smoac-control inquiry-sheet__submit",
    ghostBtn: "smoac-control inquiry-sheet__text-btn",
    linkBtn: "inquiry-sheet__text-btn",
  };
}

export interface QuickClientAccountSignupFieldsProps {
  variant: QuickClientAccountAuthVariant;
  idPrefix: string;
  firstName: string;
  email: string;
  password: string;
  confirmPassword: string;
  onFirstNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  /** Inquiry sheet — paragraph above fields */
  supportText?: ReactNode;
  /** Inquiry sheet — note under the email field */
  privacyText?: string;
  ofAge: boolean;
  onOfAgeChange: (value: boolean) => void;
  /**
   * Increment when Continue is pressed and the two passwords differ.
   * Inquiry create-account only — the fields shake and stay red until they match.
   */
  passwordMismatchAttempt?: number;
}

export function QuickClientAccountSignupFields({
  variant,
  idPrefix,
  firstName,
  email,
  password,
  confirmPassword,
  onFirstNameChange,
  onEmailChange,
  onPasswordChange,
  onConfirmPasswordChange,
  supportText,
  privacyText = "We share your email with the specialist so they can reply. You can finish your profile later.",
  ofAge,
  onOfAgeChange,
  passwordMismatchAttempt = 0,
}: QuickClientAccountSignupFieldsProps) {
  const classes = authClasses(variant);
  const [passwordMismatch, setPasswordMismatch] = useState(false);
  const [passwordShake, setPasswordShake] = useState(false);
  const passwordRef = useRef(password);
  const confirmPasswordRef = useRef(confirmPassword);
  passwordRef.current = password;
  confirmPasswordRef.current = confirmPassword;

  useEffect(() => {
    if (password === confirmPassword) setPasswordMismatch(false);
  }, [password, confirmPassword]);

  useEffect(() => {
    if (!passwordMismatchAttempt) return;
    const mismatch = passwordRef.current !== confirmPasswordRef.current;
    if (!mismatch) {
      setPasswordMismatch(false);
      return;
    }
    setPasswordMismatch(true);
    setPasswordShake(false);
    const frame = requestAnimationFrame(() => setPasswordShake(true));
    return () => cancelAnimationFrame(frame);
  }, [passwordMismatchAttempt]);

  const passwordFields =
    variant === "inquiry-sheet" ? (
      <div
        className={cn(
          "inquiry-sheet__password-fields",
          passwordMismatch && "inquiry-sheet__password-fields--error",
          passwordShake && "inquiry-sheet__password-fields--shake"
        )}
        onAnimationEnd={(event) => {
          if (
            event.animationName !== "inquiry-password-shake" &&
            event.animationName !== "inquiry-password-shake-reduced"
          ) {
            return;
          }
          setPasswordShake(false);
        }}
      >
        <label className={classes.label} htmlFor={`${idPrefix}-password`}>
          Password
        </label>
        <PasswordInput
          id={`${idPrefix}-password`}
          variant="inquiry"
          autoComplete="new-password"
          placeholder="Create a password"
          value={password}
          aria-invalid={passwordMismatch}
          onChange={(event) => onPasswordChange(event.target.value)}
        />
        <label className={classes.label} htmlFor={`${idPrefix}-confirm-password`}>
          Confirm password
        </label>
        <PasswordInput
          id={`${idPrefix}-confirm-password`}
          variant="inquiry"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          aria-invalid={passwordMismatch}
          onChange={(event) => onConfirmPasswordChange(event.target.value)}
        />
      </div>
    ) : (
      <>
        <label className={classes.label} htmlFor={`${idPrefix}-password`}>
          Password
        </label>
        <input
          id={`${idPrefix}-password`}
          type="password"
          className={classes.input}
          autoComplete="new-password"
          placeholder="Create a password"
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
        />
        <label className={classes.label} htmlFor={`${idPrefix}-confirm-password`}>
          Confirm password
        </label>
        <input
          id={`${idPrefix}-confirm-password`}
          type="password"
          className={classes.input}
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          onChange={(event) => onConfirmPasswordChange(event.target.value)}
        />
      </>
    );

  const fields = (
    <>
      {variant === "inquiry-sheet" && supportText ? (
        <p className={classes.support}>{supportText}</p>
      ) : null}
      <label className={classes.label} htmlFor={`${idPrefix}-first-name`}>
        First name
      </label>
      <input
        id={`${idPrefix}-first-name`}
        className={classes.input}
        autoComplete="given-name"
        value={firstName}
        onChange={(event) => onFirstNameChange(event.target.value)}
      />
      <label className={classes.label} htmlFor={`${idPrefix}-email`}>
        Email
      </label>
      <input
        id={`${idPrefix}-email`}
        type="email"
        className={classes.input}
        autoComplete="email"
        inputMode="email"
        value={email}
        onChange={(event) => onEmailChange(event.target.value)}
      />
      {passwordFields}
      {variant === "login-gate" ? (
        <p className={classes.helper}>You can complete your profile anytime.</p>
      ) : (
        <p className={classes.privacy}>{privacyText}</p>
      )}
      <LegalAgreementNotice
        className={variant === "inquiry-sheet" ? "auth-legal-notice--start" : undefined}
        ofAge={ofAge}
        onOfAgeChange={onOfAgeChange}
      />
    </>
  );

  if (classes.form) {
    return <div className={classes.form}>{fields}</div>;
  }

  return fields;
}

export interface QuickClientAccountSigninFieldsProps {
  variant: QuickClientAccountAuthVariant;
  idPrefix: string;
  email: string;
  password: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  /** Inquiry sheet — paragraph above fields */
  supportText?: string;
}

export function QuickClientAccountSigninFields({
  variant,
  idPrefix,
  email,
  password,
  onEmailChange,
  onPasswordChange,
  supportText,
}: QuickClientAccountSigninFieldsProps) {
  const classes = authClasses(variant);

  const fields = (
    <>
      {variant === "inquiry-sheet" && supportText ? (
        <p className={classes.support}>{supportText}</p>
      ) : null}
      <label className={classes.label} htmlFor={`${idPrefix}-signin-email`}>
        Email
      </label>
      <input
        id={`${idPrefix}-signin-email`}
        type="email"
        className={classes.input}
        autoComplete="email"
        value={email}
        onChange={(event) => onEmailChange(event.target.value)}
      />
      <label className={classes.label} htmlFor={`${idPrefix}-signin-password`}>
        Password
      </label>
      {variant === "inquiry-sheet" ? (
        <PasswordInput
          id={`${idPrefix}-signin-password`}
          variant="inquiry"
          autoComplete="current-password"
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
        />
      ) : (
        <input
          id={`${idPrefix}-signin-password`}
          type="password"
          className={classes.input}
          autoComplete="current-password"
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
        />
      )}
    </>
  );

  if (classes.form) {
    return <div className={classes.form}>{fields}</div>;
  }

  return fields;
}

export function QuickClientAccountAuthError({
  variant,
  message,
}: {
  variant: QuickClientAccountAuthVariant;
  message: string | null;
}) {
  if (!message) return null;
  return (
    <p className={authClasses(variant).error} role="alert">
      {message}
    </p>
  );
}

export interface QuickClientAccountAuthActionsProps {
  variant: QuickClientAccountAuthVariant;
  view: "signup" | "signin";
  sending: boolean;
  signupCta: string;
  signInCta: string;
  onSignup: () => void;
  onSignIn: () => void;
  onSwitchToSignin: () => void;
  onSwitchToSignup: () => void;
  onOpenFullLogin?: (event?: React.MouseEvent) => void;
  /** Inquiry: "Already have an account? Sign in" vs modal: "Log in" */
  switchToSigninLabel?: string;
  signupDisabled?: boolean;
}

export function QuickClientAccountAuthActions({
  variant,
  view,
  sending,
  signupCta,
  signInCta,
  onSignup,
  onSignIn,
  onSwitchToSignin,
  onSwitchToSignup,
  onOpenFullLogin,
  switchToSigninLabel,
  signupDisabled = false,
}: QuickClientAccountAuthActionsProps) {
  const classes = authClasses(variant);
  const signinSwitchLabel =
    switchToSigninLabel ??
    (variant === "inquiry-sheet"
      ? "Already have an account? Sign in"
      : "Already have an account? Log in");

  const buttons =
    view === "signup" ? (
      <>
        <FastActivateButton
          className={classes.primaryBtn}
          disabled={sending || signupDisabled}
          onActivate={onSignup}
        >
          {sending ? "Continuing…" : signupCta}
        </FastActivateButton>
        <FastActivateButton
          className={classes.ghostBtn}
          onActivate={onSwitchToSignin}
        >
          {signinSwitchLabel}
        </FastActivateButton>
      </>
    ) : (
      <>
        <FastActivateButton
          className={classes.primaryBtn}
          disabled={sending}
          onActivate={onSignIn}
        >
          {sending ? "Signing in…" : signInCta}
        </FastActivateButton>
        <FastActivateButton
          className={classes.ghostBtn}
          onActivate={onSwitchToSignup}
        >
          Create a quick account instead
        </FastActivateButton>
        <HeaderChromeLink
          href={LOGIN_PATH}
          className={classes.linkBtn}
          onActivate={() => onOpenFullLogin?.()}
        >
          Open full sign in
        </HeaderChromeLink>
      </>
    );

  if (variant === "login-gate") {
    return <div className={classes.actions}>{buttons}</div>;
  }

  return buttons;
}
