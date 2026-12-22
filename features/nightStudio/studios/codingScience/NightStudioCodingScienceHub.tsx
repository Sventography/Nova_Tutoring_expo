import React, { Suspense, lazy, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { CODING_SCIENCE_STUDIO_MODULES } from "./registry";
import { CodingScienceSkeleton, GoldButton, StudioCard, StudioHeading, StudioMuted, studioStyles as s } from "./studioUi";

const CodingLabStudio = lazy(() => import("./CodingLabStudio"));
const AstronomyStudio = lazy(() => import("./AstronomyStudio"));
const AnatomyBiologyStudio = lazy(() => import("./AnatomyBiologyStudio"));

export default function NightStudioCodingScienceHub() {
  const [open, setOpen] = useState<string | null>(null);

  if (open === "coding-lab") {
    return (
      <Suspense fallback={<CodingScienceSkeleton />}>
        <CodingLabStudio onBack={() => setOpen(null)} />
      </Suspense>
    );
  }
  if (open === "astronomy") {
    return (
      <Suspense fallback={<CodingScienceSkeleton />}>
        <AstronomyStudio onBack={() => setOpen(null)} />
      </Suspense>
    );
  }
  if (open === "anatomy-biology") {
    return (
      <Suspense fallback={<CodingScienceSkeleton />}>
        <AnatomyBiologyStudio onBack={() => setOpen(null)} />
      </Suspense>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <StudioHeading>Coding & Science Studios</StudioHeading>
      <StudioMuted>Wave 3 flagship labs. Each studio is interactive: run code, tap the sky, inspect a cell, then check your reasoning.</StudioMuted>
      {CODING_SCIENCE_STUDIO_MODULES.map((module) => (
        <StudioCard key={module.id}>
          <Text style={s.subhead}>{module.title}</Text>
          <Text style={s.body}>{module.summary}</Text>
          <GoldButton title={`Enter ${module.title}`} onPress={() => setOpen(module.id)} />
        </StudioCard>
      ))}
      <View />
    </ScrollView>
  );
}
