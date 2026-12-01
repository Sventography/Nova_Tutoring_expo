// app/_lib/quizHistory.ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import { readLearningHistory, withLearningHistory } from "../../features/learning/historyStore";

export type QuizHistoryEntry = {
  id: string;
  topicId: string;
  title: string;
  total: number;
  correct: number;
  percent: number;
  finishedAt: string; // ISO string
};

function normalizeEntry(
  raw: any,
  defaultFinishedAtNow = false
): QuizHistoryEntry | null {
  if (!raw) return null;
  const topicId = String(raw.topicId || "");
  const title = String(raw.title || topicId || "Quiz");
  const total = Number(raw.total || 0);
  const correct = Number(raw.correct || 0);
  const percent =
    typeof raw.percent === "number"
      ? raw.percent
      : total
      ? Math.round((correct / total) * 100)
      : 0;
  const rawFinishedAt =
    raw.finishedAt ||
    raw.finishedAtISO ||
    raw.completedAt ||
    raw.completed_at ||
    raw.createdAt ||
    raw.created_at ||
    raw.timestamp ||
    raw.date ||
    "";

  const finishedAt =
    typeof rawFinishedAt === "string" &&
    rawFinishedAt.trim()
      ? rawFinishedAt.trim()
      : defaultFinishedAtNow
      ? new Date().toISOString()
      : "";

  const id =
    typeof raw.id === "string" && raw.id
      ? raw.id
      : `${topicId || "quiz"}-${finishedAt}`;

  return {
    id,
    topicId,
    title,
    total,
    correct,
    percent,
    finishedAt,
  };
}

async function readEntries(key: string): Promise<QuizHistoryEntry[]> {
  const entries = (await readLearningHistory(key))
    .map(item => normalizeEntry(item))
    .filter((entry): entry is QuizHistoryEntry => entry !== null);
  return entries.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}

export function getAll(owner?: string | null): Promise<QuizHistoryEntry[]> {
  return withLearningHistory("quizHistory", owner, readEntries);
}

type AddParams = {
  topicId: string;
  title: string;
  total: number;
  correct: number;
  percent: number;
  finishedAt?: string;
};

export async function add(e: AddParams, owner?: string | null) {
  const entry = normalizeEntry(e, true);
  if (!entry) return;
  await withLearningHistory("quizHistory", owner, async key => {
    const list = await readEntries(key);
    list.unshift(entry);
    await AsyncStorage.setItem(key, JSON.stringify(list.slice(0, 200)));
  });
}

export function clear(owner?: string | null): Promise<void> {
  return withLearningHistory("quizHistory", owner, key => AsyncStorage.removeItem(key));
}
