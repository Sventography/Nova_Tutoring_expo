// app/hooks/useDailyLoginReward.ts
import { useEffect, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { useCoins } from "../context/CoinsContext";
import { useUser } from "../context/UserContext";
import { showToast } from "../utils/toast";
import { awardGuestDailyLogin } from "../../features/rewards/guestDailyLogin";

function getTodayKey() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2,"0"), String(now.getDate()).padStart(2,"0")].join("-");
}

export default function useDailyLoginReward() {
  const wallet = useCoins();
  const { ready, supabaseUserId } = useUser() as any;
  const walletRef = useRef(wallet);
  walletRef.current = wallet;
  const completedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !wallet.ready) return;
    const owner = supabaseUserId ?? "guest";
    if (completedRef.current === owner) return;
    let cancelled = false;
    const run = async () => {
      try {
        if (supabaseUserId) {
          const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
          if (sessionError || cancelled || sessionData.session?.user?.id !== supabaseUserId) return;
          const { data, error } = await supabase.rpc("nova_claim_daily_login");
          if (error) throw error;
          if (cancelled) return;
          completedRef.current = owner;
          const amount = Number(data?.coins_awarded);
          if (data?.awarded === true && (amount === 5 || amount === 20)) {
            showToast(amount === 20 ? "Daily login bonus: +20 coins!" : "Thanks for checking in today: +5 coins!");
          }
          await walletRef.current.refreshCoins();
          return;
        }
        const { coinsAwarded: reward } = await awardGuestDailyLogin(AsyncStorage, getTodayKey(), () => !cancelled);
        if (cancelled) return;
        completedRef.current = owner;
        await walletRef.current.refreshCoins();
        if (!cancelled && reward > 0) showToast(reward === 20 ? "Daily login bonus: +20 coins!" : "Thanks for checking in today: +5 coins!");
      } catch (error) { console.warn("[useDailyLoginReward] reward unavailable:", error); }
    };
    void run();
    return () => { cancelled = true; };
  }, [ready, supabaseUserId, wallet.ready]);
}
