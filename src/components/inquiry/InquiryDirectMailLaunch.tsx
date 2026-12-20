"use client";

import { useEffect } from "react";
import "@/styles/inquiry-direct-mail.css";

export function InquiryDirectMailLaunch({
  recipientName,
  mailto,
  threadHref,
  label,
}: {
  recipientName: string;
  mailto: string;
  threadHref: string;
  label: string;
}) {
  useEffect(() => {
    window.location.href = mailto;
  }, [mailto]);

  return (
    <main className="legal-page">
      <article className="legal-page__article inquiry-direct-mail">
        <p className="legal-page__eyebrow">SMOAC</p>
        <h1 className="legal-page__title">Email {recipientName}</h1>
        <p className="legal-page__lede">
          A new draft to {recipientName} should open in your mail app. If it
          doesn’t, use the button.
        </p>
        <a className="inquiry-direct-mail__button" href={mailto}>
          {label}
        </a>
        <p className="inquiry-direct-mail__thread">
          <a className="legal-page__link" href={threadHref}>
            Open conversation in SMOAC
          </a>
        </p>
      </article>
    </main>
  );
}
