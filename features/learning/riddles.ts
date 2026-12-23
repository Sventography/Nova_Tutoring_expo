import { GUEST_META_KEY, readGuestWallet, writeGuestWallet } from "../../app/_lib/guestWallet";
import { withStorageLock } from "../storage/withStorageLock";

type Storage = Parameters<typeof readGuestWallet>[0];
type GuestProgress = { date: string; results: boolean[]; bonus: boolean };
export const RIDDLE_PROGRESS = "nova:riddle-progress";

export function riddleCountKey(owner: string | null, date: string) {
  return owner ? `@nova/riddle-count/${owner}/${date}` : `riddles:${date}:count`;
}

// Only map equivalent answers for this exact clue. The server still verifies
// the slot, current question, canonical answer and eligibility for credit.
export function canonicalRiddleAnswer(question: string, answer: string): string {
  const norm = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (norm(question) !== "what can you break even if you never pick it up or touch it") return answer;
  return /^(?:(?:a|the|my|your) )?(?:promise|heart|vow|law)$/.test(norm(answer)) ? "promise" : answer;
}

async function loadProgress(
  storage: Storage, saved: string | undefined, date: string, pair: { q: string }[],
): Promise<GuestProgress> {
  if (saved) {
    const state = JSON.parse(saved);
    if (state.date === date) {
      if (!Array.isArray(state.results) || state.results.length > 2 ||
          state.results.some((item: unknown) => typeof item !== "boolean") ||
          typeof state.bonus !== "boolean") throw Error("Invalid saved riddles.");
      return state;
    }
  }
  // Older versions stored guest progress outside the wallet. Keep completed
  // slots occupied even if the app closed before all legacy keys were written.
  const [rawCount, rawCorrect, done, bonus] = await Promise.all(
    ["count", "correct", "done", "bonus"].map(k => storage.getItem(`riddles:${date}:${k}`)),
  );
  const prior = JSON.parse(rawCorrect || "{}");
  const count = Math.max(Number(rawCount || 0), done === "1" || bonus === "1" || prior[pair[1].q]
    ? 2 : prior[pair[0].q] ? 1 : 0);
  if (!Number.isInteger(count) || count < 0) throw Error("Invalid riddle count.");
  return { date, results: pair.slice(0, count).map(item => !!prior[item.q]), bonus: bonus === "1" };
}

export async function guestRiddles(storage: Storage, date: string, pair: { q: string }[]) {
  const wallet = await readGuestWallet(storage);
  return loadProgress(storage, wallet.riddles, date, pair);
}

export function submitGuestRiddle(
  storage: Storage, date: string, pair: { q: string }[], slot: number, correct: boolean,
  answerReward: number, bonusReward: number, isCurrent: () => boolean,
) {
  return withStorageLock(GUEST_META_KEY, async () => {
    const wallet = await readGuestWallet(storage);
    const state = await loadProgress(storage, wallet.riddles, date, pair);
    const guard = Number(await storage.getItem("@nova/guest.reset.guard.v2"));
    if (!isCurrent() || guard > Date.now()) throw Error("Guest session changed.");
    if (slot !== state.results.length || (slot !== 0 && slot !== 1)) {
      return { results: state.results, newlySubmitted: false, answerCoins: 0, perfectBonusCoins: 0, balance: wallet.value };
    }
    const results = [...state.results, correct];
    const perfect = slot === 1 && results.every(Boolean) && !state.bonus;
    const answerCoins = correct ? answerReward : 0;
    const perfectBonusCoins = perfect ? bonusReward : 0;
    const balance = wallet.value + answerCoins + perfectBonusCoins;
    if (![answerCoins, perfectBonusCoins, balance].every(n => Number.isSafeInteger(n) && n >= 0)) {
      throw Error("Invalid riddle credit.");
    }
    // Progress, answer credit and bonus share one canonical write. No second
    // credit is issued on a double tap, relaunch, or retry after an interruption.
    await writeGuestWallet(storage, {
      ...wallet, value: balance, riddles: JSON.stringify({ date, results, bonus: state.bonus || perfect }),
    });
    return { results, newlySubmitted: true, answerCoins, perfectBonusCoins, balance };
  });
}
