"use client";

import { SPECIALIST_FAQ_ANSWER_MAX, SPECIALIST_FAQ_QUESTIONS, draftSpecialistFaqAnswers } from "@/lib/specialist-faqs";
import type { SpecialistFaqAnswers } from "@/lib/specialist-faqs";
import { cn } from "@/lib/utils";

export function SpecialistFaqFields({
  value,
  onChange,
}: {
  value: SpecialistFaqAnswers;
  onChange: (next: SpecialistFaqAnswers) => void;
}) {
  const answers = draftSpecialistFaqAnswers(value);

  return (
    <div className="specialist-faq-editor">
      <p className="specialist-faq-editor__lead">
        Answer the questions you want clients to see. A blank answer stays off
        your public FAQs.
      </p>
      <ol className="specialist-faq-editor__list">
        {SPECIALIST_FAQ_QUESTIONS.map((item, index) => {
          const answer = answers[item.id];
          const published = answer.trim().length > 0;
          return (
            <li key={item.id} className="specialist-faq-editor__item">
              <label className="login-field">
                <span className="login-field__label">
                  {index + 1}. {item.question}
                </span>
                <textarea
                  className="login-field__input dashboard-edit-textarea profile-edit-input specialist-faq-editor__input"
                  rows={3}
                  maxLength={SPECIALIST_FAQ_ANSWER_MAX}
                  value={answer}
                  placeholder="Write an answer"
                  onChange={(event) =>
                    onChange({
                      ...answers,
                      [item.id]: event.target.value.slice(
                        0,
                        SPECIALIST_FAQ_ANSWER_MAX
                      ),
                    })
                  }
                />
              </label>
              <p className="specialist-faq-editor__meta">
                <span
                  className={cn(
                    "specialist-faq-editor__status",
                    published && "specialist-faq-editor__status--public"
                  )}
                >
                  {published ? "Public" : "Hidden"}
                </span>
                <span>
                  {answer.length}/{SPECIALIST_FAQ_ANSWER_MAX}
                </span>
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
