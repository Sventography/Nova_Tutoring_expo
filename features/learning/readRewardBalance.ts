import { batchProfileRead } from "../../app/_lib/profileReadBatch";
import { supabase } from "../../app/lib/supabase";

// Legacy reward RPCs may quote gross credits. A failed preflight suppresses
// presentation only. It never blocks the claim or substitutes a local credit.
export async function readRewardBalance(owner: string | null): Promise<number | null> {
  if (!owner) return null;
  try {
    const { data, error } = await batchProfileRead(owner, "id, coins", select =>
      supabase.from("profiles").select(select).eq("id", owner).maybeSingle());
    if (error || data?.id !== owner || data.coins == null) return null;
    const value = Number(data.coins);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  } catch { return null; }
}
