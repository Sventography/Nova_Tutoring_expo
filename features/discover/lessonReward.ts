import { discoveryForId } from "../../app/_lib/discoveryModel";
import { GUEST_META_KEY, readGuestWallet, writeGuestWallet } from "../../app/_lib/guestWallet";
import { withStorageLock } from "../storage/withStorageLock";

type LessonReceipt = {
  status: "applied" | "duplicate";
  lesson_id: string;
  balance: number;
  coins_awarded: number;
};

/** Client lesson coins stay off until the matching server flag and SQL are approved. */
export function lessonRewardsEnabled() {
  return process.env.EXPO_PUBLIC_LESSON_REWARDS_ENABLED === "true";
}

export function lessonReceipt(raw: unknown, lesson: string): LessonReceipt {
  const r = raw as LessonReceipt;
  if (!r || !discoveryForId(lesson) || r.lesson_id !== lesson ||
      !["applied", "duplicate"].includes(r.status) ||
      !Number.isSafeInteger(r.balance) || !Number.isSafeInteger(r.coins_awarded) ||
      r.coins_awarded < 0 || r.coins_awarded > 5 || r.coins_awarded > r.balance ||
      (r.status === "duplicate" && r.coins_awarded !== 0)) {
    throw Error("Lesson reward not confirmed.");
  }
  return r;
}

export function creditGuestLesson(storage: Parameters<typeof readGuestWallet>[0], lesson: string,
                                  active: () => boolean) {
  return withStorageLock(GUEST_META_KEY, async () => {
    const wallet = await readGuestWallet(storage);
    const guard = Number(await storage.getItem("@nova/guest.reset.guard.v2"));
    if (!active() || guard > Date.now()) {
      throw Error("Wallet is changing.");
    }
    const lessons = wallet.lessons ?? [];
    const duplicate = lessons.includes(lesson);
    const receipt = lessonReceipt({
      status: duplicate ? "duplicate" : "applied", lesson_id: lesson,
      coins_awarded: duplicate ? 0 : 5, balance: duplicate ? wallet.value : wallet.value + 5,
    }, lesson);
    if (!duplicate) await writeGuestWallet(storage, {
      ...wallet, value: receipt.balance, lessons: [...lessons, lesson],
    });
    return receipt;
  });
}
