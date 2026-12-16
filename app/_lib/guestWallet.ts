type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export const GUEST_COINS_KEY = "@nova/coins:guest:v4";
export const GUEST_META_KEY = GUEST_COINS_KEY + ":meta:v2";
// Preserve the opaque receipt from earlier wallets during unrelated coin transactions.
type Wallet = { value: number; discovery: unknown; quiz?: string; certificates?: string[]; lessons?: string[]; riddles?: string; achievements?: string[] };

export async function readGuestWallet(storage: Storage): Promise<Wallet> {
  const [balance, meta] = await Promise.all([storage.getItem(GUEST_COINS_KEY), storage.getItem(GUEST_META_KEY)]);
  if (meta) {
    let record;
    try { record = JSON.parse(meta); } catch { /* Older wallets can have unreadable auxiliary metadata. */ }
    if (record?.walletVersion === 1) {
      if (!Number.isSafeInteger(record.value)) throw Error("Invalid guest wallet.");
      return { value: record.value, discovery: record.discovery ?? null,
        ...(typeof record.quiz === "string" && { quiz: record.quiz }),
        ...(Array.isArray(record.lessons) && { lessons: record.lessons }),
        ...(typeof record.riddles === "string" && { riddles: record.riddles }),
        ...(Array.isArray(record.certificates) && { certificates: record.certificates }),
        ...(Array.isArray(record.achievements) && { achievements: record.achievements }) };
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
export function withGuestCredit(wallet: Wallet, value: number, reason: string, achievementId?: string): Wallet {
  if ((reason === "achievement" || reason === "streak_achievement") && achievementId && value > wallet.value) {
    const prior = wallet.achievements ?? [];
    if (prior.includes(achievementId)) return wallet;
    return { ...wallet, value, achievements: [...prior, achievementId] };
  }
  return { ...wallet, value };
}
