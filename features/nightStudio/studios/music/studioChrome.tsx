import React from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { NIGHT_GOLD } from "./palette";
import { coachingDepth, voiceCoachingUnlocked, type SubscriptionTier } from "../types";

export function StudioCard({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[styles.chip, selected ? styles.chipOn : null]}
    >
      <Text style={[styles.chipText, selected ? styles.chipTextOn : null]}>{selected ? "✓ " : ""}{label}</Text>
    </Pressable>
  );
}

export function GoldButton({
  label,
  onPress,
  tone = "gold",
}: {
  label: string;
  onPress: () => void;
  tone?: "gold" | "ghost";
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.button, tone === "gold" ? styles.buttonGold : styles.buttonGhost]}
    >
      <Text style={[styles.buttonText, tone === "gold" ? styles.buttonTextGold : styles.buttonTextGhost]}>{label}</Text>
    </Pressable>
  );
}

export function CoachPanel({
  title,
  body,
  tips,
  tier,
  voiceOn,
  onToggleVoice,
}: {
  title: string;
  body: string;
  tips: readonly string[];
  tier: SubscriptionTier;
  voiceOn: boolean;
  onToggleVoice: () => void;
}) {
  const depth = coachingDepth(tier);
  const voiceOk = voiceCoachingUnlocked(tier);
  return (
    <StudioCard>
      <Text style={styles.kicker}>AI TEACHER</Text>
      <Text style={styles.heading}>{title}</Text>
      <Text style={styles.body}>{depth === "preview" ? `${body} Demo keeps coaching short so you can try the studio.` : body}</Text>
      {tips.map((tip) => (
        <Text key={tip} style={styles.secondary}>• {tip}</Text>
      ))}
      {depth === "text" ? (
        <Text style={styles.secondary}>Standard includes written coaching. Spoken voice coaching unlocks on Premium and Pro.</Text>
      ) : null}
      {voiceOk ? (
        <GoldButton
          label={voiceOn ? "Spoken coaching on" : "Spoken coaching off"}
          onPress={onToggleVoice}
          tone={voiceOn ? "gold" : "ghost"}
        />
      ) : (
        <Text style={styles.secondary}>Voice coaching stays locked on this plan. Local tips still teach every drill.</Text>
      )}
    </StudioCard>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: NIGHT_GOLD.elevated,
    borderColor: NIGHT_GOLD.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },
  chip: {
    borderWidth: 1,
    borderColor: NIGHT_GOLD.border,
    backgroundColor: NIGHT_GOLD.elevated,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  chipOn: { borderColor: NIGHT_GOLD.gold, backgroundColor: "#1A1810" },
  chipText: { color: NIGHT_GOLD.ivory, fontWeight: "700" },
  chipTextOn: { color: NIGHT_GOLD.goldBright },
  button: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 44,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  buttonGold: { backgroundColor: NIGHT_GOLD.gold, borderColor: NIGHT_GOLD.gold },
  buttonGhost: { backgroundColor: NIGHT_GOLD.elevated, borderColor: NIGHT_GOLD.border },
  buttonText: { fontWeight: "800", fontSize: 15 },
  buttonTextGold: { color: NIGHT_GOLD.ink },
  buttonTextGhost: { color: NIGHT_GOLD.ivory },
  kicker: { color: NIGHT_GOLD.gold, fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  heading: { color: NIGHT_GOLD.ivory, fontSize: 20, lineHeight: 26, fontWeight: "800" },
  body: { color: NIGHT_GOLD.ivory, fontSize: 15, lineHeight: 22 },
  secondary: { color: NIGHT_GOLD.secondary, fontSize: 14, lineHeight: 20 },
});
