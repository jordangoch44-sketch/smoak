"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import "@/styles/password-input.css";

type PasswordInputVariant = "login" | "internal" | "inquiry" | "gate";

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  variant?: PasswordInputVariant;
  /** Show a green check when this value matches its pair. */
  matched?: boolean;
}

const VARIANT_INPUT_CLASS: Record<PasswordInputVariant, string> = {
  login: "login-field__input",
  internal: "internal-login__input",
  inquiry: "inquiry-sheet__input",
  gate: "login-gate__input",
};

function EyeShowIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M2.036 12.322a1 1 0 0 1 0-.644C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
      <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
  );
}

function EyeHideIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
    </svg>
  );
}

export function PasswordInput({
  variant = "login",
  className,
  id: idProp,
  disabled,
  matched = false,
  ...inputProps
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const autoId = useId();
  const id = idProp ?? autoId;

  return (
    <div
      className={[
        "password-input",
        `password-input--${variant}`,
        matched ? "password-input--matched" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <input
        {...inputProps}
        id={id}
        disabled={disabled}
        type={visible ? "text" : "password"}
        className={[
          VARIANT_INPUT_CLASS[variant],
          "password-input__field",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      />
      {matched ? (
        <span className="password-input__match">
          <svg
            className="password-input__match-icon"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#4ade80"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M4.5 12.75l6 6 9-13.5" />
          </svg>
          <span className="sr-only">Passwords match</span>
        </span>
      ) : null}
      <button
        type="button"
        className="password-input__toggle"
        onClick={() => setVisible((current) => !current)}
        disabled={disabled}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        aria-controls={id}
      >
        <span className="password-input__icon" aria-hidden="true">
          {visible ? <EyeHideIcon /> : <EyeShowIcon />}
        </span>
      </button>
    </div>
  );
}
