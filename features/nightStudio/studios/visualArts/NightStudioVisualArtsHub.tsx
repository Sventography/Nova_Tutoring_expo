import React, { Suspense, lazy, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { VISUAL_ARTS_STUDIO_MODULES, type VisualArtsStudioId } from "./registry";
import { Card, StudioText } from "./studioUi";
import { VISUAL_ARTS_THEME as T } from "./theme";

const PaintingDrawingStudio = lazy(() => import("./PaintingDrawingStudio"));
const CinematographyStudio = lazy(() => import("./CinematographyStudio"));
const ScreenwritingStudio = lazy(() => import("./ScreenwritingStudio"));

export function NightStudioVisualArtsHubSkeleton() {
  return (
    <View style={styles.screen} accessibilityLabel="Loading Visual Arts studios">
      <View style={styles.skelTitle} />
      <View style={styles.skelLine} />
      <View style={styles.skelCard} />
      <View style={styles.skelCard} />
      <View style={styles.skelCard} />
    </View>
  );
}

function HubBody() {
  const [open, setOpen] = useState<VisualArtsStudioId | null>(null);

  if (open === "painting") {
    return (
      <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
        <PaintingDrawingStudio onBack={() => setOpen(null)} />
      </Suspense>
    );
  }
  if (open === "cinematography") {
    return (
      <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
        <CinematographyStudio onBack={() => setOpen(null)} />
      </Suspense>
    );
  }
  if (open === "screenwriting") {
    return (
      <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
        <ScreenwritingStudio onBack={() => setOpen(null)} />
      </Suspense>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <StudioText title>Visual Arts, Film & Storytelling</StudioText>
      <StudioText muted>
        Night Studio Wave 2. Three flagship benches for seeing, lighting, and writing a scene. Open one and work with your hands.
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

export default function NightStudioVisualArtsHub() {
  return (
    <Suspense fallback={<NightStudioVisualArtsHubSkeleton />}>
      <HubBody />
    </Suspense>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  skelTitle: { height: 28, margin: 16, borderRadius: 8, backgroundColor: T.surface, borderWidth: 1, borderColor: T.gold },
  skelLine: { height: 16, marginHorizontal: 16, borderRadius: 8, backgroundColor: T.border },
  skelCard: {
    height: 110,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: T.surface,
    borderWidth: 1,
    borderColor: T.border,
  },
});
