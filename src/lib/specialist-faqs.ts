/** Fixed client questions. Specialists write the answers; blank ones stay private. */

export const SPECIALIST_FAQ_ANSWER_MAX = 600;

export const SPECIALIST_FAQ_QUESTIONS = [
  {
    id: "first-session",
    question: "What should I expect in a first session?",
  },
  {
    id: "right-fit",
    question: "Who do you work best with?",
  },
  {
    id: "frequency",
    question: "How often do clients usually see you?",
  },
  {
    id: "format",
    question: "Do you meet in person, virtually, or both?",
  },
  {
    id: "prepare",
    question: "What should I bring or prepare?",
  },
  {
    id: "limitations",
    question: "Can you work with injuries, conditions, or specific goals?",
  },
  {
    id: "progress",
    question: "What does progress usually look like?",
  },
  {
    id: "scheduling",
    question: "How do cancellations and rescheduling work?",
  },
  {
    id: "between-sessions",
    question: "How do we stay in touch between sessions?",
  },
  {
    id: "pricing",
    question: "What is included in your rate?",
  },
] as const;

export type SpecialistFaqId = (typeof SPECIALIST_FAQ_QUESTIONS)[number]["id"];

export type SpecialistFaqAnswers = Record<SpecialistFaqId, string>;

export interface PublicSpecialistFaq {
  id: SpecialistFaqId;
  question: string;
  answer: string;
}

export function emptySpecialistFaqAnswers(): SpecialistFaqAnswers {
  return Object.fromEntries(
    SPECIALIST_FAQ_QUESTIONS.map((item) => [item.id, ""])
  ) as SpecialistFaqAnswers;
}

/** Editor copy. Keeps a space the specialist is still typing. */
export function draftSpecialistFaqAnswers(value: unknown): SpecialistFaqAnswers {
  const answers = emptySpecialistFaqAnswers();
  if (!value || typeof value !== "object") return answers;
  const source = value as Record<string, unknown>;
  for (const item of SPECIALIST_FAQ_QUESTIONS) {
    const raw = source[item.id];
    if (typeof raw !== "string") continue;
    answers[item.id] = raw.slice(0, SPECIALIST_FAQ_ANSWER_MAX);
  }
  return answers;
}

export function normalizeSpecialistFaqAnswers(
  value: unknown
): SpecialistFaqAnswers {
  const answers = emptySpecialistFaqAnswers();
  if (!value || typeof value !== "object") return answers;
  const source = value as Record<string, unknown>;
  for (const item of SPECIALIST_FAQ_QUESTIONS) {
    const raw = source[item.id];
    if (typeof raw !== "string") continue;
    answers[item.id] = raw.trim().slice(0, SPECIALIST_FAQ_ANSWER_MAX);
  }
  return answers;
}

export function countAnsweredSpecialistFaqs(
  value: unknown
): number {
  const answers = normalizeSpecialistFaqAnswers(value);
  return SPECIALIST_FAQ_QUESTIONS.filter((item) => answers[item.id].length > 0)
    .length;
}

/** Public profile list — unanswered questions are omitted. */
export function publicSpecialistFaqs(value: unknown): PublicSpecialistFaq[] {
  const answers = normalizeSpecialistFaqAnswers(value);
  return SPECIALIST_FAQ_QUESTIONS.flatMap((item) => {
    const answer = answers[item.id];
    if (!answer) return [];
    return [{ id: item.id, question: item.question, answer }];
  });
}
