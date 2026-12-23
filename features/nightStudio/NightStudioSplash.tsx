import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { BACK_TAP_TARGET } from "../../app/_lib/screenChrome";
import { StudioText } from "./StudioText";
import { NIGHT_STUDIO_THEME as T } from "./theme";

type Props = {
  paddingTop: number;
  paddingBottom: number;
  paddingHorizontal?: number;
  demoBadge: string | null;
  onEnter: () => void;
  onBack: () => void;
};

export function NightStudioSplash({ paddingTop, paddingBottom, paddingHorizontal = 24, demoBadge, onEnter, onBack }: Props) {
  return (
    <LinearGradient colors={["#070709", "#0E0F14", "#070709"]} style={styles.root}>
      <ScrollView
        contentContainerStyle={[styles.page, { paddingTop, paddingBottom, paddingHorizontal }]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          style={({ pressed }) => [styles.back, pressed && { opacity: 0.72 }]}
        >
          <Ionicons name="chevron-back" color={T.champagne} size={20} />
          <StudioText style={styles.backLabel}>Back</StudioText>
        </Pressable>
        <View style={styles.mark}>
          <Ionicons name="moon" size={28} color={T.champagne} />
        </View>
        <StudioText style={styles.kicker}>SVENTOGRAPHY STUDIOS</StudioText>
        <StudioText accessibilityRole="header" style={styles.title}>Night Studio</StudioText>
        <View style={styles.hairline} />
        <StudioText style={styles.pitch}>
          A quiet evening workshop for craft, music, making, and clear thinking. Choose a bench, finish a lesson, and keep the note.
        </StudioText>
        {demoBadge ? (
          <View style={styles.badge} accessibilityRole="text">
            <StudioText style={styles.badgeText}>{demoBadge}</StudioText>
          </View>
        ) : null}
        <View style={styles.points}>
          {[
            "Browse every topic before a lesson begins.",
            "The free demo clock starts only when you open a lesson.",
            "Finished lessons file in your Journal and can earn Nova Coins.",
          ].map((line) => (
            <View key={line} style={styles.point}>
              <View style={styles.dot} />
              <StudioText style={styles.pointText}>{line}</StudioText>
            </View>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Enter Night Studio"
          onPress={onEnter}
          style={({ pressed }) => [styles.cta, pressed && { opacity: 0.82 }]}
        >
          <StudioText style={styles.ctaText}>Enter Night Studio</StudioText>
        </Pressable>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  page: { paddingHorizontal: 24, gap: 16, maxWidth: 640, width: "100%", alignSelf: "center" },
  back: { minHeight: BACK_TAP_TARGET, flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  backLabel: { color: T.champagne, fontWeight: "700" },
  mark: {
    width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: T.border, backgroundColor: T.surface, marginTop: 12,
  },
  kicker: { color: T.gold, fontSize: 12, lineHeight: 18, fontWeight: "800", letterSpacing: 1.6 },
  title: { color: T.champagne, fontSize: 40, lineHeight: 46, fontWeight: "800", letterSpacing: -0.8 },
  hairline: { height: 1, backgroundColor: T.gold, opacity: 0.55, width: 96 },
  pitch: { color: T.muted, fontSize: 17, lineHeight: 26 },
  badge: {
    alignSelf: "flex-start", borderWidth: 1, borderColor: T.border, backgroundColor: T.card,
    borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8,
  },
  badgeText: { color: T.champagne, fontWeight: "700", fontSize: 13, lineHeight: 18 },
  points: { gap: 10, marginTop: 8 },
  point: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: T.gold, marginTop: 9 },
  pointText: { flex: 1, color: T.text },
  cta: {
    minHeight: 52, borderRadius: 16, alignItems: "center", justifyContent: "center",
    backgroundColor: T.gold, marginTop: 12,
  },
  ctaText: { color: T.ink, fontWeight: "800", fontSize: 17 },
});
