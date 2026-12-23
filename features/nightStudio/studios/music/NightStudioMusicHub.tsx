import React, { Suspense, lazy, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { NightStudioModuleId, SubscriptionTier } from "../types";
import { MUSIC_STUDIO_MODULES } from "./registry";
import { NIGHT_GOLD } from "./palette";
import { GoldButton } from "./studioChrome";

const LearnToSingStudio = lazy(() => import("./LearnToSingStudio"));
const GuitarUkuleleStudio = lazy(() => import("./GuitarUkuleleStudio"));
const PianoStudio = lazy(() => import("./PianoStudio"));

function GoldFallback() {
  return (
    <View style={styles.fallback} accessibilityLabel="Loading Night Studio music lab">
      <ActivityIndicator color={NIGHT_GOLD.gold} />
      <Text style={styles.fallbackText}>Opening the gold studio…</Text>
    </View>
  );
}

function isMusicStudioId(value: string | null | undefined): value is NightStudioModuleId {
  return value === "learn-to-sing" || value === "guitar-ukulele" || value === "piano";
}

export default function NightStudioMusicHub({
  subscriptionTier = "standard",
  studioId = null,
  onBack,
  hideBack = false,
}: {
  subscriptionTier?: SubscriptionTier;
  studioId?: NightStudioModuleId | string | null;
  onBack?: () => void;
  hideBack?: boolean;
}) {
  const locked = isMusicStudioId(studioId) ? studioId : null;
  const [active, setActive] = useState<NightStudioModuleId | null>(locked);

  useEffect(() => {
    if (locked) setActive(locked);
  }, [locked]);

  function closeStudio() {
    if (locked && onBack) {
      onBack();
      return;
    }
    setActive(null);
  }

  if (active) {
    return (
      <View style={styles.page}>
        {hideBack && locked ? null : (
          <GoldButton label={locked ? "Back to Night Studio" : "Back to Music studios"} onPress={closeStudio} />
        )}
        <View style={styles.studio}>
          <Suspense fallback={<GoldFallback />}>
            {active === "learn-to-sing" ? <LearnToSingStudio subscriptionTier={subscriptionTier} /> : null}
            {active === "guitar-ukulele" ? <GuitarUkuleleStudio subscriptionTier={subscriptionTier} /> : null}
            {active === "piano" ? <PianoStudio subscriptionTier={subscriptionTier} /> : null}
          </Suspense>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.page}>
      {onBack && !hideBack ? <GoldButton label="Back to Night Studio" onPress={onBack} /> : null}
      <Text accessibilityRole="header" style={styles.title}>Music & Performance</Text>
      <Text style={styles.secondary}>Wave 1 studios. Heavy labs load only when you open them.</Text>
      <View style={styles.wrap}>
        {MUSIC_STUDIO_MODULES.map((module) => (
          <Pressable
            key={module.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active === module.id }}
            onPress={() => setActive(module.id)}
            style={({ pressed }) => [styles.card, active === module.id ? styles.cardOn : null, pressed && { borderColor: NIGHT_GOLD.gold, opacity: 0.86 }]}
          >
            <Text style={styles.cardTitle}>{module.title}</Text>
            <Text style={styles.secondary}>{module.summary}</Text>
            <Text style={styles.gold}>{module.teachFocus}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: NIGHT_GOLD.obsidian, padding: 16, gap: 12 },
  studio: { flex: 1 },
  title: { color: NIGHT_GOLD.ivory, fontSize: 28, lineHeight: 34, fontWeight: "800" },
  secondary: { color: NIGHT_GOLD.secondary, fontSize: 14, lineHeight: 20 },
  gold: { color: NIGHT_GOLD.goldBright, fontSize: 13, fontWeight: "700" },
  wrap: { gap: 10 },
  card: {
    borderWidth: 1,
    borderColor: NIGHT_GOLD.border,
    backgroundColor: NIGHT_GOLD.elevated,
    borderRadius: 16,
    padding: 14,
    gap: 6,
    minHeight: 44,
  },
  cardOn: { borderColor: NIGHT_GOLD.gold },
  cardTitle: { color: NIGHT_GOLD.ivory, fontSize: 18, fontWeight: "800" },
  fallback: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: NIGHT_GOLD.elevated,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: NIGHT_GOLD.border,
  },
  fallbackText: { color: NIGHT_GOLD.goldBright, fontWeight: "700" },
});
