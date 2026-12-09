export const BOSS_ADVENTURES = ["silent-film", "moon-outpost", "music-studio", "art-exhibition"] as const;
export type BossAdventureId = (typeof BOSS_ADVENTURES)[number];

export const BOSS_COSMETIC: Record<BossAdventureId, string> = {
  "silent-film": "cosmetic:boss-film-slate",
  "moon-outpost": "cosmetic:boss-lunar-pin",
  "music-studio": "cosmetic:boss-score-ribbon",
  "art-exhibition": "cosmetic:boss-gallery-frame",
};

export type BossPrompt = { prompt: string; choices: string[] };
export type BossQuiz = { status: "quiz"; adventureId: BossAdventureId; prompts: [BossPrompt, BossPrompt] };
export type BossClear = {
  status: "cleared" | "applied" | "duplicate";
  adventureId: BossAdventureId;
  cosmetic: string;
  chapter: 2;
};
export type BossView = BossQuiz | BossClear | { status: "incorrect"; adventureId: BossAdventureId } | { status: "closed" };

const IDS = new Set<string>(BOSS_ADVENTURES);

export function isBossAdventure(id: string): id is BossAdventureId {
  return IDS.has(id);
}

/** The opening scene is chapter 1. Leaving it is the boss gate for chapter 2. */
export function isChapterGate(adventureId: string, sceneId: string, startScene: string) {
  return isBossAdventure(adventureId) && sceneId === startScene;
}

export function bossEventKey(userId: string, adventureId: string) {
  return `adventure-boss:${userId}:${adventureId}`;
}

function prompt(value: unknown): BossPrompt | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const choices = row.choices;
  if (typeof row.prompt !== "string" || !row.prompt.trim()) return null;
  if (!Array.isArray(choices) || choices.length !== 4 || new Set(choices).size !== 4) return null;
  if (!choices.every(choice => typeof choice === "string" && choice.trim())) return null;
  if ("correct" in row || "correct_index" in row) return null;
  return { prompt: row.prompt, choices: choices as string[] };
}

export function parseBoss(raw: unknown): BossView {
  if (!raw || typeof raw !== "object") throw Error("Boss checkpoint could not be read.");
  const row = raw as Record<string, unknown>;
  if (row.status === "closed") return { status: "closed" };
  if (typeof row.adventure_id !== "string" || !isBossAdventure(row.adventure_id)) {
    throw Error("Boss checkpoint could not be read.");
  }
  if (row.status === "quiz") {
    const prompts = row.prompts;
    if (!Array.isArray(prompts) || prompts.length !== 2) throw Error("Boss checkpoint could not be read.");
    const first = prompt(prompts[0]);
    const second = prompt(prompts[1]);
    if (!first || !second) throw Error("Boss checkpoint could not be read.");
    return { status: "quiz", adventureId: row.adventure_id, prompts: [first, second] };
  }
  if (row.status === "incorrect") return { status: "incorrect", adventureId: row.adventure_id };
  if (row.status === "cleared" || row.status === "applied" || row.status === "duplicate") {
    if (row.cosmetic !== BOSS_COSMETIC[row.adventure_id] || row.chapter !== 2) {
      throw Error("Boss checkpoint could not be read.");
    }
    return { status: row.status, adventureId: row.adventure_id, cosmetic: row.cosmetic, chapter: 2 };
  }
  throw Error("Boss checkpoint could not be read.");
}

export function chapterUnlocked(cleared: boolean) {
  return cleared;
}
