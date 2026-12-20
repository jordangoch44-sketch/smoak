import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SPECIALIST_FAQ_ANSWER_MAX,
  SPECIALIST_FAQ_QUESTIONS,
  countAnsweredSpecialistFaqs,
  draftSpecialistFaqAnswers,
  normalizeSpecialistFaqAnswers,
  publicSpecialistFaqs,
} from "@/lib/specialist-faqs";

describe("specialist faqs", () => {
  it("keeps ten stable questions and drops unknown answers", () => {
    const answers = normalizeSpecialistFaqAnswers({
      "first-session": "  We start with a conversation.  ",
      "not-a-question": "hidden",
      frequency: 3,
    });
    assert.equal(Object.keys(answers).length, SPECIALIST_FAQ_QUESTIONS.length);
    assert.equal(answers["first-session"], "We start with a conversation.");
    assert.equal(answers.frequency, "");
    assert.equal("not-a-question" in answers, false);
  });

  it("publishes only filled answers, in question order", () => {
    const answers = normalizeSpecialistFaqAnswers({
      pricing: "Single sessions and packs.",
      "first-session": "A shorter intro session.",
    });
    assert.equal(countAnsweredSpecialistFaqs(answers), 2);
    assert.deepEqual(
      publicSpecialistFaqs(answers).map((item) => item.id),
      ["first-session", "pricing"]
    );
    assert.deepEqual(publicSpecialistFaqs(null), []);
  });

  it("keeps a trailing space while the answer is being typed", () => {
    const draft = draftSpecialistFaqAnswers({ frequency: "Most " });
    assert.equal(draft.frequency, "Most ");
    assert.equal(normalizeSpecialistFaqAnswers(draft).frequency, "Most");
    assert.equal(countAnsweredSpecialistFaqs({ frequency: "   " }), 0);
  });

  it("caps an answer at the public length", () => {
    const long = "a".repeat(SPECIALIST_FAQ_ANSWER_MAX + 40);
    const answers = normalizeSpecialistFaqAnswers({ prepare: long });
    assert.equal(answers.prepare.length, SPECIALIST_FAQ_ANSWER_MAX);
  });
});
