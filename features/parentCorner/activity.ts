// Practice events keep a short label and a duration. They never keep prompts,
// answers, journal text, or other freeform account content.

export const PRACTICE_KINDS = [
  "ask",
  "riddle",
  "daily_quest",
  "verified_quiz",
  "quiz",
  "journal",
  "night_studio",
  "adventure",
  "flashcards",
  "relax",
] as const;

export type PracticeKind = (typeof PRACTICE_KINDS)[number];

export type PracticeOutcome = "completed" | "correct" | "incorrect";

export type PracticeEvent = {
  kind: PracticeKind;
  topic: string | null;
  outcome: PracticeOutcome | null;
  durationSeconds: number;
  at: string;
};

export const MAX_TOPIC_LENGTH = 80;
export const MAX_DURATION_SECONDS = 7200;
export const MAX_PRACTICE_EVENTS = 400;

const KIND_SET = new Set<string>(PRACTICE_KINDS);
const OUTCOMES = new Set<string>(["completed", "correct", "incorrect"]);

export function parentCornerPinKey(owner: string) {
  return "@nova/parent-corner/pin.v1/" + encodeURIComponent(owner);
}

export function parentCornerActivityKey(owner: string) {
  return "@nova/parent-corner/activity.v1/" + encodeURIComponent(owner);
}

export function parentCornerStorageKeys(owner: string) {
  return [parentCornerPinKey(owner), parentCornerActivityKey(owner)];
}

export function isAccountOwner(owner: string | null | undefined): owner is string {
  return !!owner && owner !== "guest" && owner !== "local";
}

function cleanTopic(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const topic = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!topic) return null;
  return topic.slice(0, MAX_TOPIC_LENGTH);
}

export function sanitizePracticeEvent(input: unknown, now = new Date()): PracticeEvent | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (!KIND_SET.has(String(raw.kind))) return null;
  const duration = Number(raw.durationSeconds ?? 0);
  if (!Number.isFinite(duration)) return null;
  const at = typeof raw.at === "string" && !Number.isNaN(Date.parse(raw.at))
    ? new Date(raw.at).toISOString()
    : now.toISOString();
  const outcome = OUTCOMES.has(String(raw.outcome)) ? raw.outcome as PracticeOutcome : null;
  return {
    kind: raw.kind as PracticeKind,
    topic: cleanTopic(raw.topic),
    outcome,
    durationSeconds: Math.max(0, Math.min(MAX_DURATION_SECONDS, Math.round(duration))),
    at,
  };
}

export function appendPractice(events: readonly PracticeEvent[], event: PracticeEvent): PracticeEvent[] {
  return [event, ...events].slice(0, MAX_PRACTICE_EVENTS);
}

export function practiceLabel(kind: PracticeKind): string {
  switch (kind) {
    case "ask": return "Ask";
    case "riddle": return "Riddles";
    case "daily_quest": return "Daily Quest";
    case "verified_quiz": return "Verified quiz";
    case "quiz": return "Quiz";
    case "journal": return "Journal";
    case "night_studio": return "Night Studio";
    case "adventure": return "Adventures";
    case "flashcards": return "Flashcards";
    case "relax": return "Relax";
  }
}
