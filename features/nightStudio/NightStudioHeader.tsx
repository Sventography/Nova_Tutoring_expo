import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BACK_TAP_TARGET } from "../../app/_lib/screenChrome";
import { StudioText } from "./StudioText";
import { NIGHT_STUDIO_THEME as T } from "./theme";

type Props = {
  coins: number;
  demoBadge: string | null;
  showPlans: boolean;
  onBack: () => void;
  onTour: () => void;
  onPlans: () => void;
};

export function NightStudioHeader({ coins, demoBadge, showPlans, onBack, onTour, onPlans }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back}>
          <Ionicons name="chevron-back" color={T.champagne} size={20} />
          <StudioText style={styles.backLabel}>Back</StudioText>
        </Pressable>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Tour" onPress={onTour} style={styles.tourBtn}>
            <Ionicons name="help-circle-outline" size={20} color={T.champagne} />
            <StudioText style={styles.tourText}>Tour</StudioText>
          </Pressable>
          <StudioText style={styles.coins}>{coins} Nova Coins</StudioText>
        </View>
      </View>
      <StudioText accessibilityRole="header" style={styles.title}>Night Studio</StudioText>
      <View style={styles.meta}>
        {demoBadge ? (
          <View style={styles.badge}><StudioText style={styles.badgeText}>{demoBadge}</StudioText></View>
        ) : null}
        {showPlans ? (
          <Pressable accessibilityRole="button" accessibilityLabel="View Plans" onPress={onPlans} style={styles.plans}>
            <StudioText style={styles.plansText}>View Plans</StudioText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  back: { minHeight: BACK_TAP_TARGET, flexDirection: "row", alignItems: "center", gap: 6 },
  backLabel: { color: T.champagne, fontWeight: "700" },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  tourBtn: { minHeight: BACK_TAP_TARGET, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6 },
  tourText: { color: T.champagne, fontWeight: "700", fontSize: 14 },
  coins: { color: T.champagne, fontWeight: "700" },
  title: { fontSize: 34, lineHeight: 40, fontWeight: "800", letterSpacing: -0.7 },
  meta: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  badge: {
    borderWidth: 1, borderColor: T.border, backgroundColor: T.card, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  badgeText: { color: T.champagne, fontWeight: "700", fontSize: 13 },
  plans: { minHeight: 36, justifyContent: "center" },
  plansText: { color: T.gold, fontWeight: "800" },
});
