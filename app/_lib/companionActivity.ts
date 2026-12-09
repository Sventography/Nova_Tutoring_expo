import { DeviceEventEmitter } from "react-native";
import type { CompanionActivityKey } from "./commonCompanionFriendship";

export const COMPANION_ACTIVITY_EVENT = "companion:activity";
export const COMPANION_STUDY_CONTEXT_EVENT = "companion:study-context";

export type CompanionActivityDetail = {
  activity: CompanionActivityKey;
  summary?: string;
  /** Friendship points are awarded only when this is not false. */
  award?: boolean;
};

export type PracticeQuestion = {
  prompt: string;
  choices: string[];
  answer: string;
};

export type CompanionStudyContext =
  | { type: "quiz-miss"; practice: PracticeQuestion | null }
  | { type: "ask-answer"; text: string }
  | { type: "flashcard"; front: string; back: string }
  | { type: "relax" }
  | { type: "quest-bonus" }
  | { type: "island-level" };

export function emitCompanionActivity(detail: CompanionActivityDetail) {
  if (!detail?.activity) return;
  DeviceEventEmitter.emit(COMPANION_ACTIVITY_EVENT, detail);
}

export function emitCompanionStudyContext(detail: CompanionStudyContext) {
  DeviceEventEmitter.emit(COMPANION_STUDY_CONTEXT_EVENT, detail);
}

export function quizFinishSummary(percent: number): string {
  if (percent >= 100) return "Quiz finished with a perfect score.";
  if (percent >= 80) return "Quiz finished strong.";
  if (percent >= 50) return "Quiz finished. A second pass will make it stick.";
  return "Quiz finished. The missed ones are worth another look.";
}

export function similarPracticeQuestion<T extends { question?: string; choices?: string[]; answer?: string }>(
  items: T[] | null | undefined,
  missed: T | null | undefined
): PracticeQuestion | null {
  if (!items?.length || !missed) return null;
  const prompt = String(missed.question || "");
  const next = items.find((item) => item !== missed && String(item.question || "") !== prompt && item.choices?.length);
  if (!next?.question || !next.choices || !next.answer) return null;
  return {
    prompt: String(next.question),
    choices: next.choices.map((choice) => String(choice)),
    answer: String(next.answer),
  };
}
