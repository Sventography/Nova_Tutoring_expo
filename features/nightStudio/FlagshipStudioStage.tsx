import React, { Suspense, lazy } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { StudioText } from "./StudioText";
import type { FlagshipStudioCard } from "./flagshipCatalog";
import type { SubscriptionTier } from "./studios/types";
import { NightStudioVisualArtsHubSkeleton } from "./studios/visualArts/studioUi";
import { CodingScienceSkeleton } from "./studios/codingScience/studioUi";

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
  onBack,
}: {
  studio: FlagshipStudioCard;
  subscriptionTier: SubscriptionTier;
  onBack: () => void;
}) {
  return (
    <View style={styles.stage} testID={`night-studio-open-${studio.id}`}>
      {studio.wave === "music" ? (
        <Suspense fallback={<MusicHubSkeleton />}>
          <NightStudioMusicHub
            studioId={studio.id}
            subscriptionTier={subscriptionTier}
            onBack={onBack}
          />
        </Suspense>
      ) : null}
      {studio.wave === "visualArts" ? (
        <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
          <NightStudioVisualArtsHub
            studioId={studio.id}
            subscriptionTier={subscriptionTier}
            onBack={onBack}
          />
        </Suspense>
      ) : null}
      {studio.wave === "codingScience" ? (
        <Suspense fallback={<CodingScienceSkeleton />}>
          <NightStudioCodingScienceHub
            studioId={studio.id}
            subscriptionTier={subscriptionTier}
            onBack={onBack}
          />
        </Suspense>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: "#09090B" },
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
