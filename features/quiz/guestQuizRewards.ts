import { GUEST_META_KEY, readGuestWallet, writeGuestWallet } from "../../app/_lib/guestWallet";
import { withStorageLock } from "../storage/withStorageLock";
import { QUIZ_CORRECT_BASE_COINS, QUIZ_DAILY_BASE_COIN_LIMIT, QUIZ_TOPIC_DAILY_BASE_COIN_LIMIT,
  QUIZ_DAILY_PERFECT_BASE_BONUS } from "../../app/_lib/economy";

type Storage = Parameters<typeof readGuestWallet>[0];
export const LEGACY_QUIZ_KEY = "@nova/quiz-coin-economy:v1:guest";
export type StoredQuizCoinEconomy = {
  version: 1;
  dateKey: string;
  dailyBaseCoinsEarned: number;
  dailyActualCoinsEarned: number;
  topicBaseCoinsEarned: Record<string, number>;
  topicActualCoinsEarned: Record<string, number>;
  answerReceipts?: string[];
  perfectBonusTopicIds: string[];
  perfectBaseCoinsEarned: number;
  perfectActualCoinsEarned: number;
};

export function localDateKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function normalizeToken(value: unknown): string {
  return (
    String(value ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "unknown"
  );
}

export function safeNonNegativeInt(value: unknown): number {
  const amount = Math.floor(Number(value) || 0);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
}

export function emptyState(): StoredQuizCoinEconomy {
  return {
    version: 1,
    dateKey: localDateKey(),
    dailyBaseCoinsEarned: 0,
    dailyActualCoinsEarned: 0,
    topicBaseCoinsEarned: {},
    topicActualCoinsEarned: {},
    perfectBonusTopicIds: [],
    perfectBaseCoinsEarned: 0,
    perfectActualCoinsEarned: 0,
  };
}

function parseStored(raw: string | null): StoredQuizCoinEconomy {
  if (!raw) return emptyState();

  try {
    const parsed = JSON.parse(raw) as Partial<StoredQuizCoinEconomy>;

    if (parsed.dateKey !== localDateKey()) {
      return emptyState();
    }

    const topicBaseCoinsEarned: Record<string, number> = {};
    const topicActualCoinsEarned: Record<string, number> = {};

    for (const [key, value] of Object.entries(parsed.topicBaseCoinsEarned || {})) {
      topicBaseCoinsEarned[normalizeToken(key)] = safeNonNegativeInt(value);
    }

    for (const [key, value] of Object.entries(parsed.topicActualCoinsEarned || {})) {
      topicActualCoinsEarned[normalizeToken(key)] = safeNonNegativeInt(value);
    }

    const perfectBonusTopicIds = Array.isArray(parsed.perfectBonusTopicIds)
      ? Array.from(
          new Set(
            parsed.perfectBonusTopicIds.map((value) => normalizeToken(value))
          )
        )
      : [];

    return {
      version: 1,
      answerReceipts: Array.isArray(parsed.answerReceipts) ? parsed.answerReceipts.filter(key => typeof key === "string") : [],
      dateKey: parsed.dateKey || localDateKey(),
      dailyBaseCoinsEarned: safeNonNegativeInt(parsed.dailyBaseCoinsEarned),
      dailyActualCoinsEarned: safeNonNegativeInt(parsed.dailyActualCoinsEarned),
      topicBaseCoinsEarned,
      topicActualCoinsEarned,
      perfectBonusTopicIds,
      perfectBaseCoinsEarned: safeNonNegativeInt(parsed.perfectBaseCoinsEarned),
      perfectActualCoinsEarned: safeNonNegativeInt(parsed.perfectActualCoinsEarned),
    };
  } catch {
    throw Error("Unreadable guest quiz allowance.");
  }
}


export async function readGuestQuiz(storage: Storage): Promise<StoredQuizCoinEconomy> {
  const wallet = await readGuestWallet(storage);
  return parseStored(wallet.quiz ?? await storage.getItem(LEGACY_QUIZ_KEY));
}

async function checkGuest(storage: Storage, isCurrent: () => boolean) {
  const guard = Number(await storage.getItem("@nova/guest.reset.guard.v2"));
  if (!isCurrent() || guard > Date.now()) throw Error("Guest quiz session changed.");
}

export function awardGuestQuiz(
  storage: Storage, topic: string, kind: "correct" | "perfect", eventKey: string,
  calculate: (base: number) => number, isCurrent: () => boolean,
) {
  return withStorageLock(GUEST_META_KEY, async () => {
    const wallet = await readGuestWallet(storage);
    const current = parseStored(wallet.quiz ?? await storage.getItem(LEGACY_QUIZ_KEY));
    let reason: "awarded" | "duplicate" | "daily_limit" | "topic_limit" = "awarded";
    const perfect = kind === "perfect";
    const topicBase = current.topicBaseCoinsEarned[topic] ?? 0;
    const topicActual = current.topicActualCoinsEarned[topic] ?? 0;
    const receipts = current.answerReceipts ?? [];
    if (perfect ? current.perfectBonusTopicIds.includes(topic) : receipts.includes(eventKey)) reason = "duplicate";
    else if (!perfect && current.dailyBaseCoinsEarned >= QUIZ_DAILY_BASE_COIN_LIMIT) reason = "daily_limit";
    else if (!perfect && topicBase >= QUIZ_TOPIC_DAILY_BASE_COIN_LIMIT) reason = "topic_limit";
    await checkGuest(storage, isCurrent);
    if (reason !== "awarded") return { next: current, reason, baseCoins: 0, coinsAwarded: 0 };

    const baseCoins = perfect ? QUIZ_DAILY_PERFECT_BASE_BONUS : Math.min(QUIZ_CORRECT_BASE_COINS,
      QUIZ_DAILY_BASE_COIN_LIMIT - current.dailyBaseCoinsEarned, QUIZ_TOPIC_DAILY_BASE_COIN_LIMIT - topicBase);
    const coinsAwarded = calculate(baseCoins);
    if (!Number.isSafeInteger(coinsAwarded) || coinsAwarded < 0) throw Error("Invalid quiz award.");
    if (perfect) {
      current.perfectBonusTopicIds.push(topic);
      current.perfectBaseCoinsEarned += baseCoins;
      current.perfectActualCoinsEarned += coinsAwarded;
    } else {
      current.answerReceipts = [...receipts, eventKey];
      current.dailyBaseCoinsEarned += baseCoins;
      current.dailyActualCoinsEarned += coinsAwarded;
      current.topicBaseCoinsEarned[topic] = topicBase + baseCoins;
      current.topicActualCoinsEarned[topic] = topicActual + coinsAwarded;
    }
    // One canonical write commits the balance, receipt and daily allowance together.
    await writeGuestWallet(storage, { ...wallet, value: wallet.value + coinsAwarded, quiz: JSON.stringify(current) });
    return { next: current, reason, baseCoins, coinsAwarded };
  });
}

export function awardGuestCertificate(storage: Storage, key: string, coins: number, isCurrent: () => boolean) {
  return withStorageLock(GUEST_META_KEY, async () => {
    const wallet = await readGuestWallet(storage);
    const prior = wallet.certificates ?? [];
    const alreadyClaimed = prior.includes(key) || !!await storage.getItem(key);
    await checkGuest(storage, isCurrent);
    if (alreadyClaimed) return false;
    if (!Number.isSafeInteger(coins) || coins <= 0) throw Error("Invalid certificate award.");
    await writeGuestWallet(storage, { ...wallet, value: wallet.value + coins, certificates: [...prior, key] });
    return true;
  });
}
