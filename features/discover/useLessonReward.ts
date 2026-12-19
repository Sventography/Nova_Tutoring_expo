import { useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCoins } from "../../app/context/CoinsContext";
import { useUser } from "../../app/context/UserContext";
import { verifiedWalletRequest } from "../commerce/verifiedWalletRequest";
import { celebrateLesson } from "../learning/coinCelebration";
import { creditGuestLesson, lessonReceipt, lessonRewardsEnabled } from "./lessonReward";

export function useLessonReward() {
  const { session, ready, supabaseUserId } = useUser();
  const { refreshCoins } = useCoins();
  const [claimBusy, setBusy] = useState(false);
  const [claimMessage, setMessage] = useState<string | null>(null);
  const lock = useRef(false);
  const owner = supabaseUserId ?? null;
  const current = useRef(owner);
  current.current = owner;

  async function claimLesson(lesson: string) {
    if (!lessonRewardsEnabled()) {
      setMessage(null);
      return;
    }
    if (lock.current) return;
    if (!ready || (session?.user.id ?? null) !== owner) {
      setMessage("Your wallet is loading. Check the lesson reward again in a moment.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const receipt = owner
        ? lessonReceipt(await verifiedWalletRequest(owner, "lesson", { lesson_id: lesson }), lesson)
        : await creditGuestLesson(AsyncStorage, lesson, () => current.current === null);
      if (current.current !== owner) return;
      let synced = false;
      await refreshCoins({
        throwOnError: true,
        onVerifiedBalance(balance) {
          synced = current.current === owner && balance >= receipt.balance;
          if (synced && receipt.coins_awarded > 0) {
            celebrateLesson(owner, lesson, receipt.coins_awarded, receipt.balance);
          }
        },
      });
      if (current.current !== owner) return;
      if (!synced) {
        setMessage("Lesson complete. Your wallet is still syncing. Check the reward again without earning twice.");
        return;
      }
      setMessage(receipt.status === "duplicate" ? "This lesson’s reward is already recorded."
        : receipt.coins_awarded ? "+" + receipt.coins_awarded + " Nova Coins · First completion"
        : "Reward recorded. Your spendable balance did not increase.");
    } catch {
      if (current.current === owner) setMessage("Lesson complete. We couldn’t confirm your balance. You can check again without earning twice.");
    } finally { lock.current = false; setBusy(false); }
  }
  return { claimLesson, claimBusy, claimMessage, rewardsEnabled: lessonRewardsEnabled() };
}
