import React, { Suspense, lazy, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet } from "react-native";
import { VISUAL_ARTS_STUDIO_MODULES, type VisualArtsStudioId } from "./registry";
import { Card, NightStudioVisualArtsHubSkeleton, StudioText } from "./studioUi";
import { VISUAL_ARTS_THEME as T } from "./theme";
import type { SubscriptionTier } from "../types";

const PaintingDrawingStudio = lazy(() => import("./PaintingDrawingStudio"));
const CinematographyStudio = lazy(() => import("./CinematographyStudio"));
const ScreenwritingStudio = lazy(() => import("./ScreenwritingStudio"));

export { NightStudioVisualArtsHubSkeleton };

function isVisualArtsStudioId(value: string | null | undefined): value is VisualArtsStudioId {
  return value === "painting" || value === "cinematography" || value === "screenwriting";
}

function HubBody({
  studioId = null,
  subscriptionTier = "standard",
  onBack,
  hideBack = false,
}: {
  studioId?: VisualArtsStudioId | string | null;
  subscriptionTier?: SubscriptionTier;
  onBack?: () => void;
  hideBack?: boolean;
}) {
  const locked = isVisualArtsStudioId(studioId) ? studioId : null;
  const [open, setOpen] = useState<VisualArtsStudioId | null>(locked);
  const backLabel = locked ? "Back to Night Studio" : "Back to Visual Arts";
  const hideStudioBack = hideBack && Boolean(locked);

  useEffect(() => {
    if (locked) setOpen(locked);
  }, [locked]);

  function closeStudio() {
    if (locked && onBack) {
      onBack();
      return;
    }
    setOpen(null);
  }

  if (open === "painting") {
    return (
      <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
        <PaintingDrawingStudio
          onBack={closeStudio}
          backLabel={backLabel}
          hideBack={hideStudioBack}
          subscriptionTier={subscriptionTier}
        />
      </Suspense>
    );
  }
  if (open === "cinematography") {
    return (
      <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
        <CinematographyStudio
          onBack={closeStudio}
          backLabel={backLabel}
          hideBack={hideStudioBack}
          subscriptionTier={subscriptionTier}
        />
      </Suspense>
    );
  }
  if (open === "screenwriting") {
    return (
      <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
        <ScreenwritingStudio
          onBack={closeStudio}
          backLabel={backLabel}
          hideBack={hideStudioBack}
          subscriptionTier={subscriptionTier}
        />
      </Suspense>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {onBack && !hideBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back to Night Studio" onPress={onBack}>
          <StudioText gold>Back to Night Studio</StudioText>
        </Pressable>
      ) : null}
      <StudioText title>Visual Arts, Film & Storytelling</StudioText>
      <StudioText muted>
        Three hands-on studios for art, film, and storytelling. Pick one and start creating.
      </StudioText>
      {VISUAL_ARTS_STUDIO_MODULES.map((studio) => (
        <Pressable
          key={studio.id}
          accessibilityRole="button"
          accessibilityLabel={`Open ${studio.title}`}
          onPress={() => setOpen(studio.id)}
        >
          <Card>
            <StudioText gold>{studio.kicker}</StudioText>
            <StudioText title>{studio.title}</StudioText>
            <StudioText muted>{studio.summary}</StudioText>
            <StudioText>{studio.teaches.join(" · ")}</StudioText>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export default function NightStudioVisualArtsHub({
  studioId = null,
  subscriptionTier = "standard",
  onBack,
  hideBack = false,
}: {
  studioId?: VisualArtsStudioId | string | null;
  subscriptionTier?: SubscriptionTier;
  onBack?: () => void;
  hideBack?: boolean;
} = {}) {
  return (
    <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
      <HubBody studioId={studioId} subscriptionTier={subscriptionTier} onBack={onBack} hideBack={hideBack} />
    </Suspense>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
});
