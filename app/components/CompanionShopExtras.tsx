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
  const action = activeCompanion ? bondActionFor(activeCompanion.id, 6) : null;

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
    <View style={{ marginVertical: 8, padding: 12, backgroundColor: "#122139", borderRadius: 14 }}>
      {activeCompanion && progress ? (
        <View style={{ marginBottom: 8 }}>
          <Text style={{ color: "#f8fbff", fontWeight: "700" }}>
            {activeCompanion.title} · Level {progress.level} · {progress.stage}
          </Text>
          <Text style={{ color: "#d7ecff", fontSize: 13, marginTop: 4 }}>
            {points} friendship points{progress.nextLevelAt == null ? " · Max level" : ` · Next level at ${progress.nextLevelAt}`}
          </Text>
          <View style={{ height: 6, marginVertical: 8, borderRadius: 3, backgroundColor: "#405671" }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: "#67e8f9", width: `${progress.progress * 100}%` }} />
          </View>
          <Text style={{ color: "#d7ecff", fontSize: 13 }}>
            {action ? (action.level <= progress.level ? action.detail : `${action.title} unlocks at level ${action.level}.`)
              : "Each level adds a light to this companion’s Island. Its power stays the same."}
          </Text>
          <Text style={{ color: "#d7ecff", fontSize: 13, marginTop: 5 }}>
            Tap or hold your floating companion. Drag to move it, pinch to resize it, or tap its level badge for controls.
          </Text>
        </View>
      ) : null}
      {COMPANION_COSMETICS.map((item) => {
        const owned = isOwned(item.id);
        return (
          <Pressable key={item.id} accessibilityRole="button" disabled={owned} onPress={() => void buy(item.id)} style={{ paddingVertical: 8 }}>
            <Text style={{ color: "#f8fbff", fontWeight: "700" }}>{item.title} · {item.coinPrice} Nova Coins</Text>
            <Text style={{ color: "#d7ecff", fontSize: 13 }}>{owned ? "Owned." : item.detail}</Text>
          </Pressable>
        );
      })}
      {status ? <Text style={{ color: "#d7ecff", fontSize: 13 }} accessibilityLiveRegion="polite">{status}</Text> : null}
    </View>
  );
}
