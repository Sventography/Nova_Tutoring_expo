import { GUEST_META_KEY, readGuestWallet, writeGuestWallet } from "../../app/_lib/guestWallet";
import { withStorageLock } from "../storage/withStorageLock";

type Storage = Parameters<typeof readGuestWallet>[0];
const LEGACY_KEY = "@nova/dailyLoginReward.v1:guest";
function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
}

/** Balance and check-in count share one commit; a restart replays that receipt. */
export async function awardGuestDailyLogin(storage: Storage, dateKey: string, current: () => boolean) {
  if (!validDate(dateKey)) throw Error("Invalid login day.");
  const check = () => { if (!current()) throw Error("The guest session changed."); };
  return withStorageLock(GUEST_META_KEY, async () => {
    check();
    const resetUntil = Number(await storage.getItem("@nova/guest.reset.guard.v2"));
    check();
    if (Number.isFinite(resetUntil) && resetUntil > Date.now()) throw Error("The guest wallet is resetting.");
    const wallet = await readGuestWallet(storage);
    check();
    let prior = wallet.dailyLogin;
    if (!prior) {
      const raw = await storage.getItem(LEGACY_KEY);
      check();
      let legacy;
      try { legacy = raw ? JSON.parse(raw) : null; } catch { /* Match the old empty-marker fallback. */ }
      if (validDate(legacy?.lastAwardDate) && Number.isSafeInteger(legacy?.count) && legacy.count >= 1) {
        prior = { dateKey: legacy.lastAwardDate, count: legacy.count };
      }
    }
    if (prior && prior.dateKey >= dateKey) return { coinsAwarded: 0 };
    const count = (prior?.count ?? 0) + 1;
    const coinsAwarded = count % 7 === 0 ? 20 : 5;
    const value = wallet.value + coinsAwarded;
    if (!Number.isSafeInteger(count) || !Number.isSafeInteger(value)) throw Error("Invalid guest login balance.");
    check();
    await writeGuestWallet(storage, { ...wallet, value, dailyLogin: { dateKey, count } });
    check();
    return { coinsAwarded };
  });
}
