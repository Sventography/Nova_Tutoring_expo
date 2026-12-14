// Use the application-wide authenticated client, including its persisted native session.
import { supabase } from "../lib/supabase";
import { isUsernameAllowed } from "../_lib/usernameFilter";
export async function lbUpsert(p:{user_id:string;display_name?:string;avatar_url?:string;coins:number}) {
  const row = { ...p };
  // Do not publish a rejected name. Leaving the field out keeps a name that
  // was already on the board; this path never rewrites stored rows itself.
  if (row.display_name != null && !isUsernameAllowed(row.display_name)) {
    delete row.display_name;
  }
  return await supabase.from("coins_leaderboard").upsert(row, { onConflict: "user_id" });
}
export async function lbTop(limit=50){
  return await supabase.from("coins_leaderboard")
    .select("user_id, display_name, avatar_url, coins")
    .order("coins", { ascending:false })
    .limit(limit);
}
