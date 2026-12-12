export type DailyCheckInInput = {
  friendshipLevel: number;
  riddlesRemaining: number;
  questsRemaining: number;
  expeditionOpen: boolean;
  hintTokens: number;
};

/** One plain daily line. Playmate (level 3) and above hear what is still open. */
export function buildDailyCheckIn(input: DailyCheckInInput): string | null {
  if (input.friendshipLevel < 3) return null;
  const open: string[] = [];
  if (input.riddlesRemaining > 0) {
    open.push(input.riddlesRemaining === 1 ? "1 riddle left" : `${input.riddlesRemaining} riddles left`);
  }
  if (input.questsRemaining > 0) {
    open.push(input.questsRemaining === 1 ? "1 Daily Quest left" : `${input.questsRemaining} Daily Quests left`);
  }
  if (input.expeditionOpen) open.push("today's expedition is waiting");
  const base = open.length
    ? `Still open today: ${open.join(", ")}.`
    : "Today's riddles, Daily Quest, and expedition are done.";
  if (input.friendshipLevel >= 5 && input.hintTokens > 0) {
    return `${base} One hint is ready. It will not reveal an answer.`;
  }
  if (input.friendshipLevel >= 5) {
    return `${base} A Best Friend hint, when you have one, only nudges. It never gives the answer.`;
  }
  return base;
}

export function riddlesRemainingFromCount(count: number): number {
  const used = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return Math.max(0, 2 - used);
}
