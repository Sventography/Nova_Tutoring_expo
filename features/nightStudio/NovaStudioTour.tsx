import React from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StudioText } from "./StudioText";
import { NIGHT_STUDIO_THEME as T } from "./theme";

export const NIGHT_STUDIO_TOUR_STEPS = [
  {
    id: "topics",
    title: "Topic browser",
    body: "Browse every bench here. Pick three for tonight, or search until a topic feels right. Looking around does not start the demo clock.",
  },
  {
    id: "lesson",
    title: "Start a lesson",
    body: "Open a lesson or a music session when you are ready. That is the moment Night Studio begins keeping time.",
  },
  {
    id: "demo",
    title: "Free demo",
    body: "Your 10-minute free demo stays paused while you browse. The remaining time sits in the header once a lesson starts.",
  },
  {
    id: "coins",
    title: "Coins and controls",
    body: "Finished lessons can earn Nova Coins for the Nova Shop. Use Back, Tour, and View Plans whenever you need them.",
  },
] as const;

type Props = {
  step: number;
  onNext: () => void;
  onSkip: () => void;
};

export function NovaStudioTour({ step, onNext, onSkip }: Props) {
  const current = NIGHT_STUDIO_TOUR_STEPS[step] ?? NIGHT_STUDIO_TOUR_STEPS[0];
  const last = step >= NIGHT_STUDIO_TOUR_STEPS.length - 1;
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.overlay, { paddingBottom: 16 + insets.bottom, paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right }]} pointerEvents="box-none">
      <View style={styles.card} accessibilityRole="summary">
        <View style={styles.row}>
          <StudioText style={styles.kicker}>{step + 1} of {NIGHT_STUDIO_TOUR_STEPS.length}</StudioText>
          <Pressable accessibilityRole="button" accessibilityLabel="Skip tour" onPress={onSkip} style={({ pressed }) => [styles.skip, pressed && { opacity: 0.72 }]}>
            <StudioText style={styles.skipText}>Skip</StudioText>
          </Pressable>
        </View>
        <View style={styles.speechRow}>
          <Image
            source={require("../../app/assets/guide/nova_guide.png")}
            resizeMode="contain"
            accessible={false}
            style={styles.nova}
          />
          <View style={styles.bubble}>
            <StudioText style={styles.title}>{current.title}</StudioText>
            <StudioText style={styles.body}>{current.body}</StudioText>
          </View>
        </View>
        <View style={styles.dots}>
          {NIGHT_STUDIO_TOUR_STEPS.map((item, index) => (
            <View key={item.id} style={[styles.dot, index === step && styles.dotOn]} />
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={last ? "Got it" : "Next"}
          onPress={onNext}
          style={({ pressed }) => [styles.next, pressed && { opacity: 0.82 }]}
        >
          <StudioText style={styles.nextText}>{last ? "Got it" : "Next"}</StudioText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    backgroundColor: "rgba(7,7,9,0.62)",
    padding: 16,
  },
  card: {
    borderRadius: 22, borderWidth: 1, borderColor: T.gold, backgroundColor: T.surface,
    padding: 16, gap: 14,
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  kicker: { color: T.champagne, fontWeight: "800", letterSpacing: 0.6 },
  skip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  skipText: { color: T.muted, fontWeight: "700" },
  speechRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  nova: { width: 72, height: 96 },
  bubble: { flex: 1, gap: 6 },
  title: { color: T.champagne, fontSize: 18, lineHeight: 24, fontWeight: "800" },
  body: { color: T.text },
  dots: { flexDirection: "row", gap: 8, justifyContent: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: T.hairline },
  dotOn: { backgroundColor: T.gold, width: 18 },
  next: {
    minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: T.gold,
  },
  nextText: { color: T.ink, fontWeight: "800" },
});
