import { useEffect, useRef } from "react";
import { canonicalAvatarWrite, isPlaceholderUsername } from "../_lib/profileIdentity";
function useCoinsSafe(){ try{ return require("../context/CoinsContext").useCoins?.(); }catch{ return null; } }
function useUserSafe(){ try{ return require("../context/UserContext").useUser?.(); }catch{ return null; } }
export default function CoinsMirror(){
  const coinsCtx = useCoinsSafe(); const userCtx = useUserSafe();
  const last = useRef<number | null>(null);
  useEffect(() => {
    const coins = coinsCtx?.coins ?? null;
    const u = userCtx?.user ?? null;
    if (coins == null || !u?.id) return;
    if (coins === last.current) return;
    last.current = coins;
    const savedName = String(u.username || u.name || "").trim();
    const savedAvatar = canonicalAvatarWrite(u.avatarUrl || u.avatar || u.avatarUri);
    const row: { user_id: string; display_name?: string; avatar_url?: string; coins: number } = {
      user_id: u.id,
      coins: Number(coins) || 0,
    };
    // A missing name or photo must not publish "Nova Student" or an empty picture
    // over the leaderboard row.
    if (savedName && !isPlaceholderUsername(savedName)) row.display_name = savedName;
    if (savedAvatar?.avatar_url) row.avatar_url = savedAvatar.avatar_url;
    import("../services/leaderboard").then(({ lbUpsert }) => {
      lbUpsert(row).catch(()=>{});
    });
  }, [coinsCtx?.coins, userCtx?.user?.id, userCtx?.user?.name, userCtx?.user?.username, userCtx?.user?.avatar, userCtx?.user?.avatarUrl, userCtx?.user?.avatarUri]);
  return null;
}
