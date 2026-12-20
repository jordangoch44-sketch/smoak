"use client";

import { useState, type FormEvent } from "react";

type FormStatus = "idle" | "sending" | "sent" | "error";

export function SupportContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    setError("");
    try {
      const response = await fetch("/api/support/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          subject,
          message,
          companyWebsite,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;
      if (!response.ok || !data?.ok) {
        setStatus("error");
        setError(data?.message || "Could not send your message. Try again.");
        return;
      }
      setStatus("sent");
      setName("");
      setEmail("");
      setSubject("");
      setMessage("");
      setCompanyWebsite("");
    } catch {
      setStatus("error");
      setError("Could not send your message. Try again.");
    }
  }

  if (status === "sent") {
    return (
      <section className="support-contact" aria-labelledby="support-contact-title">
        <h2 id="support-contact-title" className="legal-page__section-title">
          Contact Smoac Support
        </h2>
        <p className="support-contact__success" role="status">
          Message sent. We’ll reply to the email you entered.
        </p>
      </section>
    );
  }

  return (
    <section className="support-contact" aria-labelledby="support-contact-title">
      <h2 id="support-contact-title" className="legal-page__section-title">
        Contact Smoac Support
      </h2>
      <p className="legal-page__p">
        Account help, listing questions, and product feedback come to the SMOAC
        team. This form does not message a trainer.
      </p>
      <form className="support-contact__form" onSubmit={(event) => void onSubmit(event)}>
        <label className="support-contact__label" htmlFor="support-name">
          Name
        </label>
        <input
          id="support-name"
          className="support-contact__input"
          name="name"
          autoComplete="name"
          required
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <label className="support-contact__label" htmlFor="support-email">
          Email
        </label>
        <input
          id="support-email"
          className="support-contact__input"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          maxLength={160}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <label className="support-contact__label" htmlFor="support-subject">
          Subject
        </label>
        <input
          id="support-subject"
          className="support-contact__input"
          name="subject"
          maxLength={120}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        />
        <label className="support-contact__label" htmlFor="support-message">
          Message
        </label>
        <textarea
          id="support-message"
          className="support-contact__input support-contact__input--area"
          name="message"
          required
          minLength={10}
          maxLength={2000}
          rows={6}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <label className="support-contact__honey" htmlFor="support-company">
          Company website
        </label>
        <input
          id="support-company"
          className="support-contact__honey"
          name="companyWebsite"
          tabIndex={-1}
          autoComplete="off"
          value={companyWebsite}
          onChange={(event) => setCompanyWebsite(event.target.value)}
        />
        {error ? (
          <p className="support-contact__error" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          className="legal-page__cta support-contact__submit"
          disabled={status === "sending"}
        >
          {status === "sending" ? "Sending…" : "Contact Smoac Support"}
        </button>
      </form>
    </section>
  );
}
