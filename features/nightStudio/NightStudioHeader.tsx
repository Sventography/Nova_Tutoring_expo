import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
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
      <LinearGradient colors={["#1A160C", "#0E0F14", "#070709"]} style={styles.hero}>
        <StudioText style={styles.kicker}>EVENING ATELIER</StudioText>
        <StudioText accessibilityRole="header" style={styles.title}>Night Studio</StudioText>
        <StudioText style={styles.subtitle}>Nine flagship studios. Watch, practice, then review what you learned.</StudioText>
        <View style={styles.hairline} />
      </LinearGradient>
      <View style={styles.meta}>
        {demoBadge ? (
          <View style={styles.badge}>
            <StudioText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.badgeText}>
              {demoBadge}
            </StudioText>
          </View>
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
  wrap: { gap: 14 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  back: { minHeight: BACK_TAP_TARGET, flexDirection: "row", alignItems: "center", gap: 6 },
  backLabel: { color: T.champagne, fontWeight: "700" },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  tourBtn: { minHeight: BACK_TAP_TARGET, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6 },
  tourText: { color: T.champagne, fontWeight: "700", fontSize: 14 },
  coins: { color: T.champagne, fontWeight: "700" },
  hero: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    gap: 8,
  },
  kicker: { color: T.gold, fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 2.2 },
  title: {
    color: T.champagne,
    fontSize: 40,
    lineHeight: 46,
    fontWeight: "800",
    letterSpacing: -0.8,
  },
  subtitle: { color: T.muted, fontSize: 15, lineHeight: 22 },
  hairline: { height: 1, backgroundColor: T.gold, opacity: 0.55, marginTop: 8 },
  meta: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  badge: {
    borderWidth: 1, borderColor: T.border, backgroundColor: T.card, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 6, maxWidth: 168, flexShrink: 1,
  },
  badgeText: { color: T.champagne, fontWeight: "700", fontSize: 13 },
  plans: { minHeight: 36, justifyContent: "center" },
  plansText: { color: T.gold, fontWeight: "800" },
});
