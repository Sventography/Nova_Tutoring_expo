import React, { Suspense, lazy } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "../../app/_lib/screenChrome";
import { StudioText } from "./StudioText";
import type { FlagshipStudioCard } from "./flagshipCatalog";
import type { SubscriptionTier } from "./studios/types";
import { NightStudioVisualArtsHubSkeleton } from "./studios/visualArts/studioUi";
import { CodingScienceSkeleton } from "./studios/codingScience/studioUi";
import { NIGHT_STUDIO_THEME as T } from "./theme";
import { nightStudioHaptic } from "./v2/haptics";

const NightStudioMusicHub = lazy(() => import("./studios/music/NightStudioMusicHub"));
const NightStudioVisualArtsHub = lazy(() => import("./studios/visualArts/NightStudioVisualArtsHub"));
const NightStudioCodingScienceHub = lazy(() => import("./studios/codingScience/NightStudioCodingScienceHub"));

function MusicHubSkeleton() {
  return (
    <View style={styles.fallback} accessibilityLabel="Loading Night Studio music lab">
      <ActivityIndicator color="#D4AF37" />
      <StudioText style={styles.fallbackText}>Opening the gold studio…</StudioText>
    </View>
  );
}

export function FlagshipStudioStage({
  studio,
  subscriptionTier,
  demoBadge,
  onBack,
}: {
  studio: FlagshipStudioCard;
  subscriptionTier: SubscriptionTier;
  demoBadge?: string | null;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();

  function exitStudio() {
    void nightStudioHaptic("impact");
    onBack();
  }

  return (
    <View style={styles.stage} testID={`night-studio-open-${studio.id}`}>
      <LinearGradient
        colors={["#14110A", "#0B0B0E", "#09090B"]}
        style={[styles.topBar, { paddingTop: topSafePadding(insets.top, 10), paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Night Studio"
          onPress={exitStudio}
          style={({ pressed }) => [styles.back, pressed && { opacity: 0.72 }]}
        >
          <Ionicons name="chevron-back" size={20} color={T.champagne} />
          <StudioText style={styles.backLabel}>Back</StudioText>
        </Pressable>
        <StudioText numberOfLines={1} style={styles.studioTitle}>{studio.title}</StudioText>
        {demoBadge ? (
          <View style={styles.pill} accessibilityRole="text" accessibilityLabel={demoBadge} testID="night-studio-demo-pill">
            <StudioText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.pillText}>{demoBadge}</StudioText>
          </View>
        ) : (
          <View style={styles.pillSpacer} />
        )}
      </LinearGradient>
      <View style={[styles.body, { paddingBottom: insets.bottom }]}>
        {studio.wave === "music" ? (
          <Suspense fallback={<MusicHubSkeleton />}>
            <NightStudioMusicHub
              studioId={studio.id}
              subscriptionTier={subscriptionTier}
              onBack={exitStudio}
              hideBack
            />
          </Suspense>
        ) : null}
        {studio.wave === "visualArts" ? (
          <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
            <NightStudioVisualArtsHub
              studioId={studio.id}
              subscriptionTier={subscriptionTier}
              onBack={exitStudio}
              hideBack
            />
          </Suspense>
        ) : null}
        {studio.wave === "codingScience" ? (
          <Suspense fallback={<CodingScienceSkeleton />}>
            <NightStudioCodingScienceHub
              studioId={studio.id}
              subscriptionTier={subscriptionTier}
              onBack={exitStudio}
              hideBack
            />
          </Suspense>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFillObject, backgroundColor: "#070709" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: T.hairline,
  },
  back: { minHeight: BACK_TAP_TARGET, minWidth: BACK_TAP_TARGET, flexDirection: "row", alignItems: "center", gap: 4 },
  backLabel: { color: T.champagne, fontWeight: "700" },
  studioTitle: { flex: 1, color: T.champagne, fontWeight: "800", fontSize: 15 },
  pill: {
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: "rgba(212,175,55,0.10)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: 148,
    flexShrink: 1,
  },
  pillText: { color: T.champagne, fontWeight: "700", fontSize: 12 },
  pillSpacer: { width: 8 },
  body: { flex: 1 },
  fallback: {
    flex: 1,
    minHeight: 160,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#141418",
  },
  fallbackText: { color: "#F5D77F", fontWeight: "700" },
});
