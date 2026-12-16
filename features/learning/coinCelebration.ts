import type { QuestReply } from "../../app/_lib/dailyQuestClient";
import type { AnswerReceipt } from "../quiz/verifiedQuiz";

type Owner = string | null;
export type CoinReward = { id: string; label: string; amount: number; balance?: number; shower?: boolean };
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
    id: ["quest", date, id].join("/"), amount, balance,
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

export function celebrateLesson(owner: Owner, lessonId: string, amount: number, balance: number) {
  if (!lessonId || !positive(balance) || balance < amount) return;
  celebrate(owner, { id: "lesson/" + lessonId, amount, balance, label: "Lesson complete" });
}

const extraLabels = {
  certificate: "Certificate bonus",
  event: "Event reward",
  archive: "First Twenty",
  studio: "Night Studio",
};

export function celebrateExtra(
  owner: Owner, kind: keyof typeof extraLabels, key: string, amount: number, balance: number,
) {
  if (!key || !positive(balance) || balance < amount) return;
  celebrate(owner, { id: kind + "/" + key, amount, balance, label: extraLabels[kind] });
}

type RiddleReceipt = {
  newlySubmitted: boolean; dayKey: string; submittedSlot: number; isCorrect: boolean;
  answerCoins: number; perfectBonusCoins: number; totalCoinsAwarded: number;
  slot0Correct: boolean; slot1Correct: boolean; answeredCount: number;
  balance: number | null;
};

export function celebrateRiddle(owner: Owner, receipt: RiddleReceipt) {
  const { dayKey, submittedSlot, answerCoins, perfectBonusCoins, totalCoinsAwarded, balance } = receipt;
  if (!receipt.newlySubmitted || !receipt.isCorrect || !dayKey ||
      (submittedSlot !== 0 && submittedSlot !== 1) ||
      !(submittedSlot === 0 ? receipt.slot0Correct : receipt.slot1Correct) ||
      !positive(balance) || !positive(answerCoins) || !positive(totalCoinsAwarded) ||
      answerCoins + perfectBonusCoins !== totalCoinsAwarded || totalCoinsAwarded > balance) return;
  if (perfectBonusCoins !== 0 &&
      (!positive(perfectBonusCoins) || receipt.answeredCount !== 2 ||
       !receipt.slot0Correct || !receipt.slot1Correct)) return;
  // One wallet transaction, two distinct visual transfers. The first must
  // finish at the intermediate balance even though the wallet is already final.
  celebrate(owner, {
    id: `riddle/${dayKey}/${submittedSlot}`, label: "Correct answer", amount: answerCoins,
    balance: balance - perfectBonusCoins,
  });
  if (perfectBonusCoins) celebrate(owner, {
    id: `riddle/${dayKey}/perfect`, label: "Both riddles correct! Here’s your bonus.",
    amount: perfectBonusCoins, balance, shower: true,
  });
}

export function celebrateMilestone(
  owner: Owner, kind: "streak" | "achievement", key: string, amount: number, balance: number,
) {
  if (!key || !positive(balance) || balance < amount) return;
  celebrate(owner, {
    id: kind + "/" + key, amount, balance,
    label: kind === "streak" ? "Daily streak" : "Achievement unlocked",
  });
}
