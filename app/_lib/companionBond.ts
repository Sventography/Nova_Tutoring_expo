import type { CommonCompanionId, FriendshipLevel } from "./commonCompanionFriendship";

export type BondActionId =
  | "similar_question"
  | "shorter_answer"
  | "pin_card"
  | "riddle_reminder"
  | "breath"
  | "perfect_note"
  | "celebrate"
  | "achievement_note"
  | "island_note"
  | "coin_receipt"
  | "comfort";

export type BondAction = {
  companionId: CommonCompanionId;
  level: FriendshipLevel;
  id: BondActionId;
  title: string;
  detail: string;
};

/** One limited action per regular companion. None of these grant coins. */
export const BOND_ACTIONS: Record<CommonCompanionId, BondAction> = {
  "companion:nova_bunny": {
    companionId: "companion:nova_bunny",
    level: 5,
    id: "similar_question",
    title: "One similar question",
    detail: "After a miss, Nova Bunny offers one more question from the same quiz. It does not award coins.",
  },
  "companion:reading_buddy": {
    companionId: "companion:reading_buddy",
    level: 5,
    id: "shorter_answer",
    title: "Say that again, shorter",
    detail: "Reading Buddy repeats the Ask answer you already have, in fewer sentences.",
  },
  "companion:star_throw": {
    companionId: "companion:star_throw",
    level: 4,
    id: "pin_card",
    title: "Pin this card",
    detail: "Star Toss keeps one revealed flashcard on the list for later.",
  },
  "companion:sleepy_moon": {
    companionId: "companion:sleepy_moon",
    level: 3,
    id: "riddle_reminder",
    title: "Riddles still open",
    detail: "Sleepy Moon reminds you on Relax when today's two riddles are not finished.",
  },
  "companion:star_blow": {
    companionId: "companion:star_blow",
    level: 4,
    id: "breath",
    title: "One breath",
    detail: "Star Blow offers a single calm breath on Relax.",
  },
  "companion:star_explode": {
    companionId: "companion:star_explode",
    level: 5,
    id: "perfect_note",
    title: "Perfect-score note",
    detail: "Star Burst marks a perfect quiz without adding coins.",
  },
  "companion:balloons": {
    companionId: "companion:balloons",
    level: 5,
    id: "celebrate",
    title: "Celebration",
    detail: "Balloons celebrate a Daily Quest bonus or an island level-up.",
  },
  "companion:party_3d": {
    companionId: "companion:party_3d",
    level: 5,
    id: "achievement_note",
    title: "Achievement note",
    detail: "Party Nova names an achievement you just unlocked.",
  },
  "companion:party_3d_2": {
    companionId: "companion:party_3d_2",
    level: 5,
    id: "island_note",
    title: "Island note",
    detail: "Party Nova 2 notices when the island levels up.",
  },
  "companion:coins_rain": {
    companionId: "companion:coins_rain",
    level: 5,
    id: "coin_receipt",
    title: "Coin receipt",
    detail: "Coin Shower repeats a coin total you already earned. It does not add more.",
  },
  "companion:hearts": {
    companionId: "companion:hearts",
    level: 4,
    id: "comfort",
    title: "After a miss",
    detail: "Heart Drift offers one steady line after a missed quiz question.",
  },
};

export function bondActionFor(companionId: string | null | undefined, level: number): BondAction | null {
  const action = (BOND_ACTIONS as Record<string, BondAction>)[String(companionId || "").replace(/-/g, "_")];
  if (!action || level < action.level) return null;
  return action;
}

export function shortenAnswer(text: string): string {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const short = sentences.slice(0, 2).join(" ");
  return short.length > 280 ? short.slice(0, 277).trimEnd() + "…" : short;
}

export function bondActionStorageKey(owner: string, day: string, actionId: string) {
  return `@nova/companion.bondAction.v1/${owner}/${day}/${actionId}`;
}
