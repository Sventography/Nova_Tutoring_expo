import {
  advanceDiscoveryStreak, discoveryStreakKey, normalizeDiscoveryStreak, type DiscoveryStreakState,
} from "./discoveryEngagement";

type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export const GUEST_COINS_KEY = "@nova/coins:guest:v4";
export const GUEST_META_KEY = GUEST_COINS_KEY + ":meta:v2";
type Wallet = { value: number; discovery: DiscoveryStreakState | null };

export async function readGuestWallet(storage: Storage): Promise<Wallet> {
  const [balance, meta] = await Promise.all([storage.getItem(GUEST_COINS_KEY), storage.getItem(GUEST_META_KEY)]);
  if (meta) {
    let record;
    try { record = JSON.parse(meta); } catch { /* Older wallets can have unreadable auxiliary metadata. */ }
    if (record?.walletVersion === 1) {
      if (!Number.isSafeInteger(record.value)) throw Error("Invalid guest wallet.");
      return { value: record.value, discovery: record.discovery ? normalizeDiscoveryStreak(record.discovery) : null };
    }
  }
  // Prior versions kept the plain balance in the first key, including wallets without metadata.
  const oldValue = Number(balance);
  return { value: Number.isFinite(oldValue) ? Math.trunc(oldValue) : 0, discovery: null };
}

export async function writeGuestWallet(storage: Storage, wallet: Wallet): Promise<void> {
  // One durable record commits the balance and reward receipt together on web and native.
  await storage.setItem(GUEST_META_KEY, JSON.stringify({
    walletVersion: 1, ...wallet, updatedAt: Date.now(), dirty: false,
  }));
  // Older clients read the numeric balance. New clients always recover the committed record.
  await storage.setItem(GUEST_COINS_KEY, String(wallet.value)).catch(() => {});
}

export async function guestDiscoveryStreak(storage: Storage, wallet: Wallet) {
  if (wallet.discovery) return wallet.discovery;
  const old = await storage.getItem(discoveryStreakKey(null));
  return normalizeDiscoveryStreak(old ? JSON.parse(old) : null);
}

export async function claimGuestDiscovery(
  storage: Storage, day: string, active: () => boolean,
): Promise<{value: number; discovery: DiscoveryStreakState}> {
  const wallet = await readGuestWallet(storage);
  const previous = await guestDiscoveryStreak(storage, wallet);
  const result = advanceDiscoveryStreak(previous, day);
  if (!active()) throw Error("Guest session changed.");
  const next = {value: wallet.value + (result.awarded ? result.state.coinsAwarded : 0), discovery: result.state};
  if (result.changed || !wallet.discovery) {
    await writeGuestWallet(storage, next);
  } else {
    // A prior crash can leave the compatibility balance one write behind.
    await storage.setItem(GUEST_COINS_KEY, String(wallet.value)).catch(() => {});
  }
  return next;
}
