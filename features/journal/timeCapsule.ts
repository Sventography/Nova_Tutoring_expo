export const CAPSULE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
export const CAPSULE_COINS = 12;

export type CapsuleNote = { id: string; createdAt: string };
export type CapsulePrompt = { prompt: string; choices: string[] };
export type CapsuleQuiz = { status: "quiz"; noteId: string; prompts: [CapsulePrompt, CapsulePrompt] };
export type CapsuleReceipt = {
  status: "applied" | "duplicate" | "incorrect";
  noteId: string;
  balance?: number;
  coinsAwarded?: number;
};
export type CapsuleView = CapsuleQuiz | CapsuleReceipt | { status: "none" } | { status: "closed" };

export function capsuleEventKey(userId: string, noteId: string) {
  return `time-capsule:${userId}:${noteId}`;
}

export function capsuleDueAt(createdAt: string) {
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return null;
  return new Date(created + CAPSULE_AFTER_MS).toISOString();
}

/** Oldest note that has been saved for about a week and has not been claimed. */
export function dueCapsule(notes: readonly CapsuleNote[], claimed: readonly string[], now: Date): CapsuleNote | null {
  const done = new Set(claimed);
  const ready = notes.filter(note => {
    if (!note.id || done.has(note.id)) return false;
    const due = capsuleDueAt(note.createdAt);
    return !!due && Date.parse(due) <= now.getTime();
  });
  ready.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  return ready[0] ?? null;
}

function prompt(value: unknown): CapsulePrompt | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const choices = row.choices;
  if (typeof row.prompt !== "string" || !row.prompt.trim()) return null;
  if (!Array.isArray(choices) || choices.length !== 4) return null;
  if (!choices.every(choice => typeof choice === "string" && choice.trim())) return null;
  if (new Set(choices).size !== 4) return null;
  if ("correct" in row || "correct_index" in row || "answer" in row) return null;
  return { prompt: row.prompt, choices: choices as string[] };
}

export function parseCapsule(raw: unknown): CapsuleView {
  if (!raw || typeof raw !== "object") throw Error("Time capsule could not be read.");
  const row = raw as Record<string, unknown>;
  if (row.status === "closed") return { status: "closed" };
  if (row.status === "none") return { status: "none" };
  if (row.status === "quiz") {
    const prompts = row.prompts;
    if (typeof row.note_id !== "string" || !Array.isArray(prompts) || prompts.length !== 2) {
      throw Error("Time capsule could not be read.");
    }
    const first = prompt(prompts[0]);
    const second = prompt(prompts[1]);
    if (!first || !second) throw Error("Time capsule could not be read.");
    return { status: "quiz", noteId: row.note_id, prompts: [first, second] };
  }
  if (row.status === "applied" || row.status === "duplicate" || row.status === "incorrect") {
    if (typeof row.note_id !== "string") throw Error("Time capsule could not be read.");
    if (row.status === "incorrect") return { status: "incorrect", noteId: row.note_id };
    const balance = row.balance;
    const coins = row.coins_awarded;
    if (typeof balance !== "number" || !Number.isSafeInteger(balance) || balance < 0) {
      throw Error("Time capsule could not be read.");
    }
    if (typeof coins !== "number" || !Number.isSafeInteger(coins) || coins < 0) {
      throw Error("Time capsule could not be read.");
    }
    if (row.status === "duplicate" && coins !== 0) throw Error("Replay cannot award coins.");
    if (row.status === "applied" && coins !== CAPSULE_COINS) throw Error("Time capsule reward could not be verified.");
    return { status: row.status, noteId: row.note_id, balance, coinsAwarded: coins };
  }
  throw Error("Time capsule could not be read.");
}
