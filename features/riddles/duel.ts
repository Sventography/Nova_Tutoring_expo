export type DuelRiddle = { q: string; a: string };
export type DuelSide = "friend" | "parent";
export type DuelWinner = "you" | DuelSide | "draw";

export const DUEL_ROUNDS = 3;
export const DUEL_SECONDS = 20;

export const DUEL_RIDDLES: readonly DuelRiddle[] = [
  { q: "What has keys but can’t open locks?", a: "piano" },
  { q: "What gets wetter the more it dries?", a: "towel" },
  { q: "What has a neck but no head?", a: "bottle" },
  { q: "What has to be broken before you can use it?", a: "egg" },
  { q: "What has many teeth but cannot bite?", a: "comb" },
  { q: "What can travel around the world while staying in the corner?", a: "stamp" },
  { q: "What has a heart that doesn’t beat?", a: "artichoke" },
  { q: "What can fill a room but takes up no space?", a: "light" },
];

export type RoundScore = { correct: boolean; millis: number };
export type DuelScore = { points: number; millis: number };

export type DuelResult = {
  opponent: DuelSide;
  you: DuelScore;
  them: DuelScore;
  winner: DuelWinner;
  playedAt: string;
  durationSeconds: number;
};

function norm(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}

export function riddleMatches(guess: string, answer: string) {
  const given = norm(guess);
  const real = norm(answer);
  if (!given || !real) return false;
  if (given === real) return true;
  const articles = new Set(["a", "an", "the"]);
  const strip = (text: string) => text.split(" ").filter(word => !articles.has(word)).join(" ");
  return strip(given) === strip(real);
}

export function pickDuelRiddles(seed: number): DuelRiddle[] {
  const bag = DUEL_RIDDLES.map((riddle, index) => ({ riddle, rank: Math.abs(Math.imul(seed + index + 1, 1103515245)) }));
  bag.sort((a, b) => a.rank - b.rank || a.riddle.a.localeCompare(b.riddle.a));
  return bag.slice(0, DUEL_ROUNDS).map(item => item.riddle);
}

export function scoreRounds(rounds: readonly RoundScore[]): DuelScore {
  return rounds.reduce((sum, round) => ({
    points: sum.points + (round.correct ? 1 : 0),
    millis: sum.millis + Math.max(0, Math.min(DUEL_SECONDS * 1000, Math.round(round.millis))),
  }), { points: 0, millis: 0 });
}

export function judgeDuel(you: DuelScore, them: DuelScore, opponent: DuelSide): DuelWinner {
  if (you.points !== them.points) return you.points > them.points ? "you" : opponent;
  if (you.millis !== them.millis) return you.millis < them.millis ? "you" : opponent;
  return "draw";
}

const SIDES = new Set(["friend", "parent"]);

export function sanitizeDuelResult(input: unknown): DuelResult | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (!SIDES.has(String(raw.opponent))) return null;
  const score = (value: unknown): DuelScore | null => {
    if (!value || typeof value !== "object") return null;
    const row = value as Record<string, unknown>;
    const points = Number(row.points);
    const millis = Number(row.millis);
    if (!Number.isInteger(points) || points < 0 || points > DUEL_ROUNDS) return null;
    if (!Number.isInteger(millis) || millis < 0 || millis > DUEL_ROUNDS * DUEL_SECONDS * 1000) return null;
    return { points, millis };
  };
  const you = score(raw.you);
  const them = score(raw.them);
  if (!you || !them) return null;
  const winner = judgeDuel(you, them, raw.opponent as DuelSide);
  if (raw.winner !== winner) return null;
  const playedAt = typeof raw.playedAt === "string" && !Number.isNaN(Date.parse(raw.playedAt))
    ? new Date(raw.playedAt).toISOString() : null;
  if (!playedAt) return null;
  const duration = Number(raw.durationSeconds);
  if (!Number.isInteger(duration) || duration < 0 || duration > 7200) return null;
  const text = JSON.stringify(raw);
  if (/"q"\s*:|"a"\s*:|prompt|answer/i.test(text)) return null;
  return {
    opponent: raw.opponent as DuelSide,
    you,
    them,
    winner,
    playedAt,
    durationSeconds: duration,
  };
}

export function duelSummary(result: DuelResult): string {
  const name = result.opponent === "parent" ? "Parent" : "Friend";
  if (result.winner === "draw") return `Draw with ${name}, ${result.you.points}–${result.them.points}`;
  if (result.winner === "you") return `You beat ${name}, ${result.you.points}–${result.them.points}`;
  return `${name} won, ${result.them.points}–${result.you.points}`;
}

export function duelKey(owner: string) {
  return "@nova/riddle-duels/v1/" + encodeURIComponent(owner);
}
