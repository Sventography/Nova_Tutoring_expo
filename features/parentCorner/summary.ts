import { practiceLabel, type PracticeEvent, type PracticeKind } from "./activity";
import { inWeek, progressWeek, PROGRESS_TIME_ZONE, type ProgressWeek } from "./week";

export type QuizSnapshot = {
  topicId?: string;
  title?: string;
  percent?: number;
  finishedAt?: string;
};

export type FocusSnapshot = {
  topicTitle?: string;
  question?: string;
  lastMissedAt?: string;
  missCount?: number;
};

export type DailyQuestSnapshot = {
  date: string;
  id: string;
  title: string;
  complete: boolean;
};

export type StreakSnapshot = {
  count?: number;
  best?: number;
  lastDate?: string | null;
  dates?: string[];
};

export type SummaryInput = {
  now?: Date;
  timeZone?: string;
  quizzes?: QuizSnapshot[];
  focus?: FocusSnapshot[];
  journalUpdatedAt?: string[];
  dailyQuests?: DailyQuestSnapshot[];
  streak?: StreakSnapshot;
  activity?: PracticeEvent[];
};

export type PracticeBucket = {
  kind: PracticeKind;
  label: string;
  sessions: number;
  durationSeconds: number;
  topics: string[];
};

export type Struggle = {
  topic: string;
  question: string | null;
  misses: number;
};

export type WeeklySummary = {
  timeZone: string;
  weekStart: string;
  weekEnd: string;
  practiced: PracticeBucket[];
  totalDurationSeconds: number;
  streak: { current: number; best: number; daysThisWeek: number; active: boolean };
  struggled: Struggle[];
  quizAverage: number | null;
};

const KIND_ORDER: PracticeKind[] = [
  "ask", "riddle", "daily_quest", "verified_quiz", "quiz", "journal", "night_studio", "adventure", "flashcards", "relax",
];

const QUIZ_KINDS = new Set<PracticeKind>(["quiz", "verified_quiz"]);

function bucket(kind: PracticeKind, buckets: Map<PracticeKind, PracticeBucket>): PracticeBucket {
  const existing = buckets.get(kind);
  if (existing) return existing;
  const created = { kind, label: practiceLabel(kind), sessions: 0, durationSeconds: 0, topics: [] };
  buckets.set(kind, created);
  return created;
}

function rememberTopic(row: PracticeBucket, topic: string | null) {
  if (!topic || row.topics.includes(topic) || row.topics.length >= 6) return;
  row.topics.push(topic);
}

function closeInTime(left: string, right: string) {
  const delta = Math.abs(Date.parse(left) - Date.parse(right));
  return !Number.isNaN(delta) && delta <= 5 * 60 * 1000;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  if (total < 60) return total === 1 ? "1 sec" : `${total} sec`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return minutes === 1 ? "1 min" : `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const hourLabel = hours === 1 ? "1 hr" : `${hours} hr`;
  return remainder ? `${hourLabel} ${remainder} min` : hourLabel;
}

export function formatWeekRange(summary: Pick<WeeklySummary, "weekStart" | "weekEnd">): string {
  const start = new Date(`${summary.weekStart}T12:00:00Z`);
  const end = new Date(`${summary.weekEnd}T12:00:00Z`);
  const sameYear = summary.weekStart.slice(0, 4) === summary.weekEnd.slice(0, 4);
  const startLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(start);
  const endLabel = new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(end);
  return sameYear ? `${startLabel} – ${endLabel}` : `${startLabel}, ${summary.weekStart.slice(0, 4)} – ${endLabel}`;
}

export function summarizeWeek(input: SummaryInput): WeeklySummary {
  const now = input.now ?? new Date();
  const week = progressWeek(now, input.timeZone || PROGRESS_TIME_ZONE);
  const buckets = new Map<PracticeKind, PracticeBucket>();
  const activity = (input.activity ?? []).filter(event => inWeek(event.at, week));
  const quizzes = (input.quizzes ?? []).filter(quiz => quiz.finishedAt && inWeek(quiz.finishedAt, week));

  for (const event of activity) {
    const row = bucket(event.kind, buckets);
    row.durationSeconds += event.durationSeconds;
    if (event.kind !== "journal") row.sessions += 1;
    rememberTopic(row, event.topic);
  }

  for (const quiz of quizzes) {
    const topic = (quiz.title || quiz.topicId || "Quiz").trim();
    const matched = activity.some(event =>
      QUIZ_KINDS.has(event.kind) &&
      (event.topic || "").trim().toLowerCase() === topic.toLowerCase() &&
      quiz.finishedAt &&
      closeInTime(event.at, quiz.finishedAt)
    );
    if (matched) continue;
    const row = bucket("quiz", buckets);
    row.sessions += 1;
    rememberTopic(row, topic);
  }

  const journalMoments = (input.journalUpdatedAt ?? []).filter(at => inWeek(at, week));
  if (journalMoments.length) {
    bucket("journal", buckets).sessions += journalMoments.length;
  }

  for (const quest of input.dailyQuests ?? []) {
    if (!quest.complete || !inWeek(quest.date, week)) continue;
    const row = bucket("daily_quest", buckets);
    row.sessions += 1;
    rememberTopic(row, quest.title);
  }

  const struggles = new Map<string, Struggle>();
  const addStruggle = (topic: string, question: string | null, misses: number) => {
    const cleanTopic = topic.trim() || "Practice";
    const cleanQuestion = question?.trim() ? question.trim().slice(0, 120) : null;
    const key = `${cleanTopic}\n${cleanQuestion ?? ""}`;
    const current = struggles.get(key) ?? { topic: cleanTopic, question: cleanQuestion, misses: 0 };
    current.misses += misses;
    struggles.set(key, current);
  };
  for (const quiz of quizzes) {
    const percent = Number(quiz.percent);
    if (!Number.isFinite(percent) || percent >= 70) continue;
    addStruggle(quiz.title || quiz.topicId || "Quiz", null, 1);
  }
  for (const miss of input.focus ?? []) {
    if (!miss.lastMissedAt || !inWeek(miss.lastMissedAt, week)) continue;
    addStruggle(miss.topicTitle || "Practice", miss.question || null, Math.max(1, Number(miss.missCount) || 1));
  }
  for (const event of activity) {
    if (event.outcome !== "incorrect" || !event.topic) continue;
    if (QUIZ_KINDS.has(event.kind)) continue;
    addStruggle(practiceLabel(event.kind), event.topic, 1);
  }

  const scored = quizzes.filter(quiz => Number.isFinite(Number(quiz.percent)));
  const streak = streakFor(input.streak, week);
  const practiced = KIND_ORDER
    .map(kind => buckets.get(kind))
    .filter((row): row is PracticeBucket => !!row && (row.sessions > 0 || row.durationSeconds > 0));

  return {
    timeZone: week.timeZone,
    weekStart: week.startKey,
    weekEnd: week.endKey,
    practiced,
    totalDurationSeconds: practiced.reduce((sum, row) => sum + row.durationSeconds, 0),
    streak,
    struggled: [...struggles.values()].sort((a, b) => b.misses - a.misses || a.topic.localeCompare(b.topic)).slice(0, 8),
    quizAverage: scored.length ? Math.round(scored.reduce((sum, quiz) => sum + Number(quiz.percent), 0) / scored.length) : null,
  };
}

function streakFor(snapshot: StreakSnapshot | undefined, week: ProgressWeek) {
  const dates = [...new Set((snapshot?.dates ?? []).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)))].sort();
  const lastDate = snapshot?.lastDate && /^\d{4}-\d{2}-\d{2}$/.test(snapshot.lastDate) ? snapshot.lastDate : null;
  const count = Math.max(0, Number(snapshot?.count) || 0);
  const active = !!lastDate && (lastDate === week.todayKey || lastDate === week.yesterdayKey) && count > 0;
  return {
    current: active ? count : 0,
    best: Math.max(active ? count : 0, Number(snapshot?.best) || 0),
    daysThisWeek: dates.filter(date => inWeek(date, week)).length,
    active,
  };
}

export function journalMoments(notes: readonly { updatedAt?: string; createdAt?: string; title?: string; body?: string }[]): string[] {
  return notes.map(note => note.updatedAt || note.createdAt || "").filter(at => !!at && !Number.isNaN(Date.parse(at)));
}

const QUEST_TITLES: Record<string, string> = {
  complete_quiz: "Finish a quiz",
  quiz_correct_10: "Correct answers",
  quiz_score_80: "High quiz score",
};

export function dailyQuestsFromStorage(entries: readonly { key: string; value: string }[], owner: string): DailyQuestSnapshot[] {
  const prefix = `@nova/dailyQuests.v1:${owner}:`;
  const rows: DailyQuestSnapshot[] = [];
  for (const entry of entries) {
    if (!entry.key.startsWith(prefix)) continue;
    const date = entry.key.slice(prefix.length, prefix.length + 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    let parsed: { progress?: Record<string, number>; claimed?: Record<string, boolean> };
    try { parsed = JSON.parse(entry.value); } catch { continue; }
    for (const id of Object.keys(QUEST_TITLES)) {
      const progress = Number(parsed?.progress?.[id] || 0);
      const claimed = parsed?.claimed?.[id] === true;
      if (!claimed && progress <= 0) continue;
      rows.push({ date, id, title: QUEST_TITLES[id], complete: true });
    }
  }
  return rows;
}

export function streakFromStorage(metaRaw: string | null, logsRaw: string | null): StreakSnapshot {
  let meta: { count?: number; best?: number; lastDate?: string | null } = {};
  let logs: Record<string, unknown> = {};
  try { meta = metaRaw ? JSON.parse(metaRaw) : {}; } catch { meta = {}; }
  try { logs = logsRaw ? JSON.parse(logsRaw) : {}; } catch { logs = {}; }
  return {
    count: Number(meta.count) || 0,
    best: Number(meta.best) || 0,
    lastDate: typeof meta.lastDate === "string" ? meta.lastDate : null,
    dates: Object.keys(logs).filter(key => logs[key] && /^\d{4}-\d{2}-\d{2}$/.test(key)),
  };
}
