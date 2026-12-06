// app/_lib/quiz.ts

import { orderSteps } from "./orderQuestion";

export type QuizItem = {
  question: string;
  answer: string;
  choices: string[];
  explanation?: string;
  /** Present only for a drag-to-order item. Omitted on multiple choice. */
  type?: "order";
  steps?: string[];
};

type RawCard = {
  question?: unknown;
  answer?: unknown;
  front?: unknown;
  back?: unknown;
  q?: unknown;
  a?: unknown;
  term?: unknown;
  definition?: unknown;
  explanation?: unknown;
  type?: unknown;
  steps?: unknown;
};

type Pair = {
  question: string;
  answer: string;
  explanation?: string;
  type?: "order";
  steps?: string[];
};

const FALLBACK_DISTRACTORS = [
  "None of these",
  "Insufficient information",
  "The opposite relationship",
  "A different underlying process",
  "An unrelated definition",
  "A special case only",
  "A reversed cause and effect",
  "A different unit or scale",
  "A false equivalence",
  "A missing required condition",
  "An outdated interpretation",
  "A calculation using the wrong operation",
  "A conclusion not supported by the evidence",
  "A rule applied in the wrong direction",
  "A result from a different topic",
  "A partially correct but incomplete statement",
];

function clean(value: unknown): string {
  return String(value ?? "").trim();
}

function normalized(value: unknown): string {
  return clean(value)
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function toPair(card: RawCard): Pair | null {
  const question = clean(
    card?.question ??
      card?.front ??
      card?.q ??
      card?.term
  );

  const answer = clean(
    card?.answer ??
      card?.back ??
      card?.a ??
      card?.definition
  );

  const explanation = clean(card?.explanation);
  const steps =
    clean(card?.type) === "order" ? orderSteps(card?.steps) : null;

  if (!question || !answer) return null;

  return {
    question,
    answer,
    explanation: explanation || undefined,
    ...(steps ? { type: "order" as const, steps } : {}),
  };
}

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];

  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(
      Math.random() * (index + 1)
    );

    [copy[index], copy[swapIndex]] = [
      copy[swapIndex],
      copy[index],
    ];
  }

  return copy;
}

function uniqueStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const display = clean(value);
    const key = normalized(display);

    if (!display || !key || seen.has(key)) continue;

    seen.add(key);
    result.push(display);
  }

  return result;
}

export function buildQuiz(
  rawCards: readonly RawCard[],
  requestedLength = 20
): QuizItem[] {
  const pairs = (Array.isArray(rawCards)
    ? rawCards
    : []
  )
    .map(toPair)
    .filter((pair): pair is Pair => !!pair);

  if (!pairs.length) return [];

  const questionCount = Math.max(
    1,
    Math.min(
      Math.floor(requestedLength) || 20,
      pairs.length
    )
  );

  // Keep a single order item in the quiz when the topic has one. Every
  // other card stays a shuffled multiple-choice question.
  const orderIndex = pairs.findIndex((pair) => pair.type === "order");
  const pinned = orderIndex >= 0 ? [pairs[orderIndex]] : [];
  const rest = pairs.filter((_, index) => index !== orderIndex);
  const room = Math.max(0, questionCount - pinned.length);
  const selectedQuestions = shuffle([
    ...pinned,
    ...shuffle(rest).slice(0, room),
  ]);

  const allTopicAnswers = uniqueStrings(
    pairs.map((pair) => pair.answer)
  );

  return selectedQuestions.map((pair) => {
    const correctKey = normalized(pair.answer);

    // Every question gets a fresh shuffle of every other real answer in
    // the selected topic. This prevents the old repeated three-answer set.
    const realAnswerPool = shuffle(
      allTopicAnswers.filter(
        (answer) =>
          normalized(answer) !== correctKey
      )
    );

    const fallbackPool = shuffle(
      FALLBACK_DISTRACTORS.filter(
        (answer) =>
          normalized(answer) !== correctKey
      )
    );

    const distractors = uniqueStrings([
      ...realAnswerPool,
      ...fallbackPool,
    ]).slice(0, 3);

    const choices = shuffle(
      uniqueStrings([
        pair.answer,
        ...distractors,
      ])
    );

    return {
      question: pair.question,
      answer: pair.answer,
      choices,
      explanation: pair.explanation,
      ...(pair.steps
        ? { type: "order" as const, steps: pair.steps }
        : {}),
    };
  });
}

export default buildQuiz;
