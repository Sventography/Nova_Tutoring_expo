import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useCoins } from "../context/CoinsContext";
import { useUser } from "../context/UserContext";
import { verifiedWalletRequest } from "../../features/commerce/verifiedWalletRequest";
import { CAMPFIRE_LOG_PRICE, campfireVisible, parseCampfire, type CampfireView } from "../../features/dailyQuest/campfire";

export default function QuestCampfire() {
  const { session } = useUser();
  const { refreshCoins } = useCoins();
  const owner = session?.user && !session.user.is_anonymous ? session.user.id : null;
  const [view, setView] = useState<CampfireView | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!owner) return;
    try {
      const next = parseCampfire(await verifiedWalletRequest(owner, "campfire", {}));
      setView(campfireVisible(next) ? next : null);
    } catch {
      setView(null);
    }
  }, [owner]);

  useEffect(() => { void load(); }, [load]);
  if (!view) return null;

  async function buyLog() {
    if (!owner || busy || view.logsHeld > 0 || view.streak <= 0) return;
    setBusy(true);
    setNote("");
    try {
      const next = parseCampfire(await verifiedWalletRequest(owner, "campfire", { action: "buy-log" }));
      if (next.status === "applied" || next.status === "duplicate" || next.status === "held") {
        setView(campfireVisible(next) ? next : null);
        setNote(next.status === "held" ? "A log is already set aside." : "A log will cover one missed day.");
        void refreshCoins();
      } else if (next.status === "insufficient") {
        setNote("Not enough Nova Coins for a log.");
      }
    } catch {
      setNote("The log could not be confirmed.");
    } finally {
      setBusy(false);
    }
  }

  const label = view.streak === 1 ? "1 day" : `${view.streak} days`;
  return (
    <View accessibilityLabel={`Campfire, ${label} streak`} style={{ marginTop: 12, gap: 8, width: "100%" }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, height: 36 }}>
        {Array.from({ length: Math.max(view.flame, 1) }, (_, index) => (
          <View key={index} style={{
            width: 10 + index * 2,
            height: 10 + view.flame * 4 + index * 2,
            borderRadius: 8,
            backgroundColor: index === view.flame - 1 ? "#FDBA74" : "#F97316",
          }} />
        ))}
      </View>
      <Text style={{ color: "#E2E8F0", fontWeight: "700" }}>{label} at the campfire</Text>
      {view.logsHeld > 0 ? <Text style={{ color: "#94A3B8" }}>A log is ready if you miss one day.</Text> : view.streak > 0 ? (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void buyLog()}>
          <Text style={{ color: "#67E8F9", fontWeight: "700" }}>{busy ? "Setting a log aside…" : `Spend ${CAMPFIRE_LOG_PRICE} coins on a log`}</Text>
        </Pressable>
      ) : null}
      {note ? <Text accessibilityLiveRegion="polite" style={{ color: "#E2E8F0" }}>{note}</Text> : null}
    </View>
  );
}
