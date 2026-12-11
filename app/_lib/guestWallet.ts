type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export const GUEST_COINS_KEY = "@nova/coins:guest:v4";
export const GUEST_META_KEY = GUEST_COINS_KEY + ":meta:v2";
// Preserve the opaque receipt from earlier wallets during unrelated coin transactions.
type QuestReceipts = { dateKey: string; ids: string[] };
type Wallet = { value: number; discovery: unknown; quiz?: string; certificates?: string[]; achievements?: string[];
  dailyQuests?: QuestReceipts; dailyLogin?: { dateKey: string; count: number } };

function questDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
}
const questIds = ["complete_quiz", "quiz_correct_10", "quiz_score_80", "bonus"];

export async function readGuestWallet(storage: Storage): Promise<Wallet> {
  const [balance, meta] = await Promise.all([storage.getItem(GUEST_COINS_KEY), storage.getItem(GUEST_META_KEY)]);
  if (meta) {
    let record;
    try { record = JSON.parse(meta); } catch { /* Older wallets can have unreadable auxiliary metadata. */ }
    if (record?.walletVersion === 1) {
      if (!Number.isSafeInteger(record.value)) throw Error("Invalid guest wallet.");
      if (record.dailyLogin !== undefined && (!questDate(record.dailyLogin?.dateKey) ||
          !Number.isSafeInteger(record.dailyLogin?.count) || record.dailyLogin.count < 1)) {
        throw Error("Invalid guest login receipt.");
      }
      if (record.dailyQuests !== undefined && (!questDate(record.dailyQuests?.dateKey) ||
          !Array.isArray(record.dailyQuests.ids) || record.dailyQuests.ids.length > 4 ||
          !record.dailyQuests.ids.every((id: unknown) => typeof id === "string" && questIds.includes(id)))) {
        throw Error("Invalid guest quest receipt.");
      }
      return { value: record.value, discovery: record.discovery ?? null,
        ...(typeof record.quiz === "string" && { quiz: record.quiz }),
        ...(Array.isArray(record.certificates) && { certificates: record.certificates }),
        ...(Array.isArray(record.achievements) && { achievements: record.achievements }),
        ...(record.dailyQuests && { dailyQuests: record.dailyQuests }),
        ...(record.dailyLogin && { dailyLogin: record.dailyLogin }) };
    }
  }
  // Prior versions kept the plain balance in the first key, including wallets without metadata.
  const oldValue = Number(balance);
  return { value: Number.isFinite(oldValue) ? Math.trunc(oldValue) : 0, discovery: null };
}

export async function writeGuestWallet(storage: Storage, wallet: Wallet): Promise<void> {
  // Keep the canonical balance and any historical receipt together on web and native.
  await storage.setItem(GUEST_META_KEY, JSON.stringify({
    walletVersion: 1, ...wallet, updatedAt: Date.now(), dirty: false,
  }));
  // Older clients read the numeric balance. New clients always recover the committed record.
  await storage.setItem(GUEST_COINS_KEY, String(wallet.value)).catch(() => {});
}

/** Called inside the guest wallet lock. Both achievement groups share a single unlock ID. */
export function withGuestCredit(wallet: Wallet, value: number, reason: string, achievementId?: string,
  quest?: { dateKey?: string; questId?: string }): Wallet {
  if ((reason === "daily_quest" || reason === "daily_quest_bonus") && value > wallet.value) {
    const id = reason === "daily_quest_bonus" ? "bonus" : quest?.questId;
    if (!questDate(quest?.dateKey) || !id || !questIds.includes(id) ||
        (reason === "daily_quest" && id === "bonus")) throw Error("Invalid guest quest credit.");
    const prior = wallet.dailyQuests;
    // Keep at most four receipts. A delayed callback from a previous day cannot
    // discard newer receipts or pay that old day again.
    if (prior && prior.dateKey > quest.dateKey) throw Error("The Daily Quest day changed.");
    const ids = prior?.dateKey === quest.dateKey ? prior.ids : [];
    if (ids.includes(id)) return wallet;
    return { ...wallet, value, dailyQuests: { dateKey: quest.dateKey, ids: [...ids, id] } };
  }
  if ((reason === "achievement" || reason === "streak_achievement") && achievementId && value > wallet.value) {
    const prior = wallet.achievements ?? [];
    if (prior.includes(achievementId)) return wallet;
    return { ...wallet, value, achievements: [...prior, achievementId] };
  }
  return { ...wallet, value };
}
