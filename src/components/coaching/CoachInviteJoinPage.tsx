"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AGE_CONFIRMATION_ERROR,
  LegalAgreementNotice,
} from "@/components/legal/LegalAgreementNotice";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { useAuthSession } from "@/hooks/useAuthSession";
import { CLIENT_DASHBOARD_PATH } from "@/lib/auth-routes";
import { quickClientSignupPasswordError } from "@/lib/auth/inquiry-auth";
import { getMarketplaceAuthClient } from "@/lib/auth/marketplace-auth";
import { getAuthCallbackUrl } from "@/lib/auth/site-origin";
import {
  claimCoachingInviteLink,
  coachingInvitePath,
  fetchCoachingInvitePreview,
  requestAcceptCoaching,
  type CoachingInvitePreview,
} from "@/lib/coaching/coaching-service";
import { formatCoachName } from "@/lib/coaching/coach-workout";
import { SITE_ROUTES } from "@/lib/navigation";
import { trackSignupStarted } from "@/lib/analytics/meta";
import "@/styles/coaching.css";

type Mode = "signup" | "signin";

const DEAD_LINK_COPY: Record<string, string> = {
  missing: "This invite link doesn’t exist. Check the link or ask your specialist for a new one.",
  revoked: "This invite link is no longer active. Ask your specialist for a new one.",
  expired: "This invite link has expired. Ask your specialist for a new one.",
  claimed: "This invite link was already used. Ask your specialist for a new one.",
};

/** /join/<token>: sign up or log in and join that specialist's roster. */
export function CoachInviteJoinPage({ token }: { token: string }) {
  const router = useRouter();
  const { isReady, session, signUp, signInWithPassword, signOut } = useAuthSession();
  const [preview, setPreview] = useState<CoachingInvitePreview | "missing" | null>(null);
  const [mode, setMode] = useState<Mode>("signup");
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [ofAge, setOfAge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  const claimStarted = useRef(false);

  useEffect(() => {
    if (session || mode !== "signup") return;
    trackSignupStarted("consumer");
  }, [session, mode]);

  useEffect(() => {
    const supabase = getMarketplaceAuthClient();
    if (!supabase) return;
    let cancelled = false;
    void fetchCoachingInvitePreview(supabase, token).then((result) => {
      if (cancelled) return;
      setPreview(result ?? "missing");
    });
    return () => {
      cancelled = true;
    };
  }, [token, session?.userId]);

  const accept = useCallback(async () => {
    const supabase = getMarketplaceAuthClient();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    let result = await requestAcceptCoaching({ token });
    if (!result.ok && result.message === "Sign in to continue.") {
      await new Promise((resolve) => {
        window.setTimeout(resolve, 400);
      });
      result = await requestAcceptCoaching({ token });
    }
    if (!result.ok && result.message === "Sign in to continue.") {
      // Fresh sign-up whose session cookie hasn't reached the server yet.
      result = await claimCoachingInviteLink(supabase, token);
    }
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    router.replace(CLIENT_DASHBOARD_PATH);
  }, [router, token]);

  useEffect(() => {
    if (claimStarted.current) return;
    if (!isReady || !session || session.role !== "client") return;
    if (!preview || preview === "missing" || preview.status !== "valid") return;
    claimStarted.current = true;
    void accept();
  }, [accept, isReady, preview, session]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === "signup") {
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
        return;
      }
    }
    setBusy(true);
    setError(null);
    const result =
      mode === "signup"
        ? await signUp("client", email, password, {
            firstName: firstName.trim(),
            emailRedirectTo: getAuthCallbackUrl(coachingInvitePath(token)) ?? undefined,
            coachingInviteToken: token,
          })
        : await signInWithPassword("client", email, password);
    if (result.ok === "confirm_email") {
      setBusy(false);
      setConfirmEmail(result.email);
      return;
    }
    if (result.ok !== true) {
      setBusy(false);
      setError(result.message);
      return;
    }
    if (result.session.role !== "client") {
      setBusy(false);
      setError("That’s a specialist account. Use a client account to join.");
      return;
    }
    /* Session effect claims the link and leaves this page. */
  }

  const coach =
    preview && preview !== "missing" && preview.specialistName.trim()
      ? preview.specialistName.trim()
      : "Your specialist";
  const coachFirst = coach === "Your specialist" ? "they" : formatCoachName(coach);
  const status = preview === "missing" ? "missing" : preview?.status;

  function renderBody() {
    if (!preview || !isReady) {
      return <p className="coach-join__muted">Loading your invite…</p>;
    }
    if (status === "accepted") {
      return (
        <>
          <p className="coach-join__copy">You’re on {coach}’s roster.</p>
          <FastActivateButton
            className="coaching-btn coaching-btn--primary coach-join__cta"
            onActivate={() => router.replace(CLIENT_DASHBOARD_PATH)}
          >
            Go to your dashboard
          </FastActivateButton>
        </>
      );
    }
    if (status && status !== "valid") {
      return (
        <>
          <p className="coach-join__copy">{DEAD_LINK_COPY[status]}</p>
          <FastActivateButton
            className="coaching-btn coach-join__cta"
            onActivate={() => router.push(SITE_ROUTES.home)}
          >
            Browse SMOAC
          </FastActivateButton>
        </>
      );
    }
    if (confirmEmail) {
      return (
        <p className="coach-join__copy">
          We sent a confirmation link to <strong>{confirmEmail}</strong>. Tap it and you’ll be
          added to {coach}’s roster.
        </p>
      );
    }
    if (session?.role === "specialist") {
      return (
        <>
          <p className="coach-join__copy">
            You’re signed in as a specialist. Sign out, then join with a client account.
          </p>
          <FastActivateButton
            className="coaching-btn coach-join__cta"
            onActivate={() => void signOut()}
          >
            Sign out
          </FastActivateButton>
        </>
      );
    }
    if (session) {
      return (
        <>
          <p className="coach-join__copy">
            {error
              ? `Signed in as ${session.email}.`
              : `Adding you to ${coach}’s roster…`}
          </p>
          {error ? (
            <FastActivateButton
              className="coaching-btn coaching-btn--primary coach-join__cta"
              disabled={busy}
              onActivate={() => void accept()}
            >
              {busy ? "Joining…" : "Try again"}
            </FastActivateButton>
          ) : null}
        </>
      );
    }
    return (
      <form className="coach-join__form" onSubmit={(event) => void submit(event)}>
        {mode === "signup" ? (
          <label className="coach-join__field">
            First name
            <input
              className="roster-send__input"
              value={firstName}
              autoComplete="given-name"
              required
              onChange={(event) => setFirstName(event.target.value)}
            />
          </label>
        ) : null}
        <label className="coach-join__field">
          Email
          <input
            className="roster-send__input"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="coach-join__field">
          Password
          <input
            className="roster-send__input"
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {mode === "signup" ? (
          <label className="coach-join__field">
            Confirm password
            <input
              className="roster-send__input"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </label>
        ) : null}
        {mode === "signup" ? (
          <p className="coach-join__muted">At least 8 characters.</p>
        ) : null}
        {mode === "signup" ? (
          <LegalAgreementNotice ofAge={ofAge} onOfAgeChange={setOfAge} />
        ) : null}
        {error ? <p className="coaching-error">{error}</p> : null}
        <button
          type="submit"
          className="coaching-btn coaching-btn--primary coach-join__cta"
          disabled={busy || (mode === "signup" && !ofAge)}
        >
          {busy
            ? "One moment…"
            : mode === "signup"
              ? "Create account & join"
              : "Log in & join"}
        </button>
        <FastActivateButton
          className="coaching-btn coaching-btn--quiet coach-join__switch"
          onActivate={() => {
            setMode(mode === "signup" ? "signin" : "signup");
            setError(null);
          }}
        >
          {mode === "signup" ? "Already have an account? Log in" : "New here? Create an account"}
        </FastActivateButton>
      </form>
    );
  }

  return (
    <main className="coach-join">
      <section className="coach-join__card">
        <p className="coaching-card__eyebrow">Coaching invite</p>
        <h1 className="coach-join__title">
          {status === "valid" || status === "accepted"
            ? `${coach} invited you to train on SMOAC`
            : "Join your coach on SMOAC"}
        </h1>
        {status === "valid" && !session ? (
          <p className="coach-join__muted">
            Create an account to get workouts from {coachFirst} on your calendar. They only see
            the workouts they send you.
          </p>
        ) : null}
        {renderBody()}
        {session && status === "valid" && error ? <p className="coaching-error">{error}</p> : null}
      </section>
    </main>
  );
}
