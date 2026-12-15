import type { QuestReply } from "../../app/_lib/dailyQuestClient";
import type { AnswerReceipt } from "../quiz/verifiedQuiz";

type Owner = string | null;
export type CoinReward = { id: string; label: string; amount: number };
type Listener = (reward: CoinReward) => void;
const positive = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) > 0;

// One ephemeral outlet for the foreground account. No wallet writes, balance
// observers, persisted events or delivery of old receipts on app launch.
let outlet: { owner: Owner; show: Listener } | undefined;
export function subscribeCoinRewards(owner: Owner, show: Listener) {
  const seen = new Set<string>();
  const current = { owner, show(reward: CoinReward) {
    if (seen.has(reward.id)) return;
    seen.add(reward.id);
    show(reward);
  }};
  outlet = current;
  return () => { if (outlet === current) outlet = undefined; };
}

function celebrate(owner: Owner, reward: CoinReward) {
  if (!outlet || outlet.owner !== owner || !positive(reward.amount)) return;
  // An unavailable presentation layer must never affect a committed claim.
  try { outlet.show(reward); } catch { /* receipt already committed */ }
}

const quests = new Set(["complete_quiz", "quiz_correct_10", "quiz_score_80"]);
function quest(owner: Owner, id: string, date: string, amount: number, balance: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !positive(balance) || balance < amount) return;
  if (id !== "bonus" && !quests.has(id)) return;
  celebrate(owner, {
    id: ["quest", date, id].join("/"), amount,
    label: id === "bonus" ? "Daily bonus" : "Daily quest complete",
  });
}

export function celebrateQuest(owner: string, id: string, receipt: QuestReply) {
  if (owner && receipt.status === "applied") {
    quest(owner, id, receipt.dateKey, receipt.coins_awarded, receipt.balance);
  }
}

export function celebrateGuestQuest(
  reason: string, meta: Record<string, unknown> | undefined, previous: number, next: number,
) {
  if (reason !== "daily_quest" && reason !== "daily_quest_bonus") return;
  if (!meta || !positive(meta.totalCoins) || previous + meta.totalCoins !== next ||
      typeof meta.dateKey !== "string") return;
  const id = reason === "daily_quest_bonus" ? "bonus" : meta.questId;
  if (typeof id !== "string" || (reason === "daily_quest" && !quests.has(id))) return;
  quest(null, id, meta.dateKey, meta.totalCoins, next);
}

// Never interrupt a timed question. Accumulate only newly acknowledged net
// credits on this screen, including a late guest perfect-score receipt.
export function createQuizSummary(attempt: string) {
  const credits = new Map<number | "perfect", number>();
  const pending: Promise<void>[] = [];
  let finished = false;
  return {
    attempt,
    answer(index: number, receipt: AnswerReceipt) {
      if (finished || receipt.status !== "answered" || !receipt.correct ||
          receipt.next.attempt_id !== attempt || credits.has(index)) return;
      if (positive(receipt.coins_awarded)) credits.set(index, receipt.coins_awarded);
      if (receipt.next.status === "complete" && positive(receipt.perfect_bonus)) {
        credits.set("perfect", receipt.perfect_bonus);
      }
    },
    guest<T extends { awarded: boolean; coinsAwarded: number }>(key: number | "perfect", promise: Promise<T>) {
      if (!finished) pending.push(promise.then(award => {
        if (award.awarded && positive(award.coinsAwarded)) credits.set(key, award.coinsAwarded);
      }, () => {}));
    },
    async finish(owner: Owner, isCurrent: () => boolean) {
      if (finished || !attempt) return;
      finished = true;
      await Promise.all(pending);
      if (!isCurrent()) return;
      const amount = [...credits.values()].reduce((sum, n) => sum + n, 0);
      celebrate(owner, { id: "quiz/" + attempt, label: "Quiz rewards", amount });
    },
  };
}

// The wallet already includes this award. Only the rendered number interpolates.
export function displayedBalance(balance: number, amount: number, progress: number) {
  return balance - amount + Math.round(amount * Math.max(0, Math.min(progress, 1)));
}
