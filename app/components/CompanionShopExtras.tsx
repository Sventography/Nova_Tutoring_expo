import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useCompanion } from "../context/CompanionContext";
import { useUser } from "../context/UserContext";
import { usePurchases } from "../context/PurchasesContext";
import { getFriendshipProgress } from "../_lib/commonCompanionFriendship";
import { bondActionFor } from "../_lib/companionBond";
import { COMPANION_COSMETICS } from "../_lib/companionCosmetics";
import { buyCompanionCosmetic } from "../_lib/companionServer";

export default function CompanionShopExtras() {
  const { activeCompanion, getFriendshipPoints } = useCompanion();
  const { supabaseUserId, session } = useUser() as { supabaseUserId?: string | null; session?: { user?: { id?: string; is_anonymous?: boolean } } | null };
  const { isOwned, reload } = usePurchases();
  const [status, setStatus] = useState<string | null>(null);
  const signedIn = !!supabaseUserId && session?.user?.id === supabaseUserId && session.user.is_anonymous !== true;
  const points = activeCompanion ? getFriendshipPoints(activeCompanion.id) : 0;
  const progress = activeCompanion ? getFriendshipProgress(points) : null;
  const next = progress && activeCompanion ? bondActionFor(activeCompanion.id, progress.level) : null;

  async function buy(id: string) {
    if (!signedIn || !supabaseUserId) {
      setStatus("Sign in to buy a companion cosmetic. The price is checked on the server.");
      return;
    }
    setStatus("Checking the server price…");
    const result = await buyCompanionCosmetic(supabaseUserId, id).catch(() => null);
    if (!result) {
      setStatus("That cosmetic can't be bought until the verified shop is available. No coins were spent.");
      return;
    }
    if (result.status === "applied" || result.status === "owned") await reload().catch(() => {});
    setStatus(result.status === "applied"
      ? "Purchased. The companion's rewards did not change."
      : result.status === "owned"
        ? "You already have this."
        : result.status === "insufficient"
          ? "Not enough Nova Coins."
          : "The server did not complete that purchase.");
  }

  return (
    <View style={{ marginTop: 8, marginBottom: 8 }}>
      {activeCompanion && progress ? (
        <Text style={{ color: "#d7ecff", fontSize: 12, marginBottom: 8 }}>
          {activeCompanion.title}: {progress.stage}. {progress.nextLevelAt == null ? "Bonded." : `${points} points, next stage at ${progress.nextLevelAt}.`}
          {next ? ` Next action: ${next.title}.` : " The next bond level unlocks one action."}
        </Text>
      ) : null}
      {COMPANION_COSMETICS.map((item) => {
        const owned = isOwned(item.id);
        return (
          <Pressable key={item.id} accessibilityRole="button" disabled={owned} onPress={() => void buy(item.id)} style={{ paddingVertical: 8 }}>
            <Text style={{ color: "#f8fbff", fontWeight: "700" }}>{item.title} · {item.coinPrice} Nova Coins</Text>
            <Text style={{ color: "#b7c9d6", fontSize: 12 }}>{owned ? "Owned." : item.detail}</Text>
          </Pressable>
        );
      })}
      {status ? <Text style={{ color: "#d7ecff", fontSize: 12 }}>{status}</Text> : null}
    </View>
  );
}
