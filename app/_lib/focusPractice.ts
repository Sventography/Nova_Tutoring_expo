// app/_lib/focusPractice.ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import { readLearningHistory, withLearningHistory } from "../../features/learning/historyStore";

const MAX_ITEMS = 500;

export type FocusPracticeMistake = {
  id: string;
  topicId: string;
  topicTitle: string;
  question: string;
  correctAnswer: string;
  lastChosenAnswer: string;
  choices: string[];
  missCount: number;
  correctAfterMissCount: number;
  firstMissedAt: string;
  lastMissedAt: string;
  lastCorrectAt?: string;
};

type RecordMistakeParams = {
  topicId: string;
  topicTitle: string;
  question: string;
  correctAnswer: string;
  chosenAnswer: string;
  choices?: string[];
};

type RecordCorrectParams = {
  topicId: string;
  question: string;
};

function clean(value: unknown): string {
  return String(value ?? "").trim();
}

function mistakeId(topicId: string, question: string): string {
  const raw = `${clean(topicId)}::${clean(question)}`.toLowerCase();
  let hash = 2166136261;

  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  return `focus-${(hash >>> 0).toString(16)}`;
}

function normalize(raw: any): FocusPracticeMistake | null {
  if (!raw || typeof raw !== "object") return null;

  const topicId = clean(raw.topicId);
  const question = clean(raw.question);
  const correctAnswer = clean(raw.correctAnswer);

  if (!topicId || !question || !correctAnswer) return null;

  const now = new Date().toISOString();

  return {
    id: clean(raw.id) || mistakeId(topicId, question),
    topicId,
    topicTitle: clean(raw.topicTitle) || topicId,
    question,
    correctAnswer,
    lastChosenAnswer: clean(raw.lastChosenAnswer),
    choices: Array.isArray(raw.choices)
      ? raw.choices.map(clean).filter(Boolean)
      : [],
    missCount: Math.max(1, Number(raw.missCount || 1)),
    correctAfterMissCount: Math.max(
      0,
      Number(raw.correctAfterMissCount || 0)
    ),
    firstMissedAt: clean(raw.firstMissedAt) || now,
    lastMissedAt: clean(raw.lastMissedAt) || now,
    lastCorrectAt: clean(raw.lastCorrectAt) || undefined,
  };
}

async function readMistakes(key: string): Promise<FocusPracticeMistake[]> {
  return (await readLearningHistory(key)).map(normalize)
    .filter((item): item is FocusPracticeMistake => item !== null);
}

export function getFocusMistakes(owner?: string | null): Promise<FocusPracticeMistake[]> {
  return withLearningHistory("focusPractice", owner, readMistakes);
}

async function saveFocusMistakes(key: string, items: FocusPracticeMistake[]) {
  const sorted = [...items]
    .sort((a, b) =>
      a.lastMissedAt < b.lastMissedAt
        ? 1
        : a.lastMissedAt > b.lastMissedAt
        ? -1
        : 0
    )
    .slice(0, MAX_ITEMS);

  await AsyncStorage.setItem(key, JSON.stringify(sorted));
}

export async function recordFocusMistake(
  params: RecordMistakeParams, owner?: string | null
): Promise<void> {
  const topicId = clean(params.topicId);
  const topicTitle = clean(params.topicTitle) || topicId;
  const question = clean(params.question);
  const correctAnswer = clean(params.correctAnswer);
  const chosenAnswer = clean(params.chosenAnswer);

  if (!topicId || !question || !correctAnswer) return;

  const id = mistakeId(topicId, question);
  const now = new Date().toISOString();
  await withLearningHistory("focusPractice", owner, async key => {
    const items = await readMistakes(key);
    const existingIndex = items.findIndex((item) => item.id === id);

    if (existingIndex >= 0) {
      const existing = items[existingIndex];

      items[existingIndex] = {
        ...existing,
        topicTitle,
        correctAnswer,
        lastChosenAnswer: chosenAnswer,
        choices: Array.isArray(params.choices)
          ? params.choices.map(clean).filter(Boolean)
          : existing.choices,
        missCount: existing.missCount + 1,
        lastMissedAt: now,
      };
    } else {
      items.unshift({
        id,
        topicId,
        topicTitle,
        question,
        correctAnswer,
        lastChosenAnswer: chosenAnswer,
        choices: Array.isArray(params.choices)
          ? params.choices.map(clean).filter(Boolean)
          : [],
        missCount: 1,
        correctAfterMissCount: 0,
        firstMissedAt: now,
        lastMissedAt: now,
      });
    }

    await saveFocusMistakes(key, items);
  });
}

export async function recordFocusCorrect(
  params: RecordCorrectParams, owner?: string | null
): Promise<void> {
  const topicId = clean(params.topicId);
  const question = clean(params.question);

  if (!topicId || !question) return;

  const id = mistakeId(topicId, question);
  await withLearningHistory("focusPractice", owner, async key => {
    const items = await readMistakes(key);
    const index = items.findIndex((item) => item.id === id);

    if (index < 0) return;

    const existing = items[index];
    items[index] = {
      ...existing,
      correctAfterMissCount: existing.correctAfterMissCount + 1,
      lastCorrectAt: new Date().toISOString(),
    };

    await saveFocusMistakes(key, items);
  });
}

export function clearFocusMistakes(owner?: string | null): Promise<void> {
  return withLearningHistory("focusPractice", owner, key => AsyncStorage.removeItem(key));
}
