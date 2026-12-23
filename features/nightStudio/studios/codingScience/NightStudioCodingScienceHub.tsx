import React, { Suspense, lazy, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { CODING_SCIENCE_STUDIO_MODULES } from "./registry";
import { CodingScienceSkeleton, GoldButton, StudioCard, StudioHeading, StudioMuted, studioStyles as s } from "./studioUi";
import type { SubscriptionTier } from "../types";

const CodingLabStudio = lazy(() => import("./CodingLabStudio"));
const AstronomyStudio = lazy(() => import("./AstronomyStudio"));
const AnatomyBiologyStudio = lazy(() => import("./AnatomyBiologyStudio"));

type CodingScienceStudioId = "coding-lab" | "astronomy" | "anatomy-biology";

function isCodingScienceStudioId(value: string | null | undefined): value is CodingScienceStudioId {
  return value === "coding-lab" || value === "astronomy" || value === "anatomy-biology";
}

export default function NightStudioCodingScienceHub({
  studioId = null,
  subscriptionTier = "standard",
  onBack,
  hideBack = false,
}: {
  studioId?: CodingScienceStudioId | string | null;
  subscriptionTier?: SubscriptionTier;
  onBack?: () => void;
  hideBack?: boolean;
} = {}) {
  const locked = isCodingScienceStudioId(studioId) ? studioId : null;
  const [open, setOpen] = useState<string | null>(locked);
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

  const backLabel = locked ? "Back to Night Studio" : "Back to studios";

  if (open === "coding-lab") {
    return (
      <Suspense fallback={<CodingScienceSkeleton />}>
        <CodingLabStudio
          onBack={closeStudio}
          backLabel={backLabel}
          hideBack={hideStudioBack}
          subscriptionTier={subscriptionTier}
        />
      </Suspense>
    );
  }
  if (open === "astronomy") {
    return (
      <Suspense fallback={<CodingScienceSkeleton />}>
        <AstronomyStudio
          onBack={closeStudio}
          backLabel={backLabel}
          hideBack={hideStudioBack}
          subscriptionTier={subscriptionTier}
        />
      </Suspense>
    );
  }
  if (open === "anatomy-biology") {
    return (
      <Suspense fallback={<CodingScienceSkeleton />}>
        <AnatomyBiologyStudio
          onBack={closeStudio}
          backLabel={backLabel}
          hideBack={hideStudioBack}
          subscriptionTier={subscriptionTier}
        />
      </Suspense>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {onBack && !hideBack ? <GoldButton title="Back to Night Studio" onPress={onBack} /> : null}
      <StudioHeading>Coding & Science</StudioHeading>
      <StudioMuted>Write and run code, explore the night sky, and look inside the human body and cells.</StudioMuted>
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
