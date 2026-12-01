// app/_lib/log-quiz-result.ts
import { add } from "../_lib/quizHistory";

export type LogQuizParams = {
  topicId: string;
  title: string;
  total: number;
  correct: number;
  percent: number;
};

/**
 * Persist a finished quiz attempt into AsyncStorage so the History tab
 * can read and display it.
 */
export async function logQuizResult(params: LogQuizParams) {
  const entry = {
    topicId: String(params.topicId || ""),
    title: params.title || "",
    total: Number(params.total || 0),
    correct: Number(params.correct || 0),
    percent: Number(params.percent || 0),
    finishedAt: new Date().toISOString(),
  };

  try {
    await add(entry);
  } catch (err) {
    console.log("[quizHistory] logQuizResult failed", err);
  }
}
