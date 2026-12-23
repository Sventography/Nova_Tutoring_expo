import React, { Suspense, lazy } from "react";
import { CodingScienceSkeleton } from "./studioUi";

export { CODING_SCIENCE_STUDIO_MODULES } from "./registry";
export type { CodingScienceStudioModule } from "./registry";
export { NIGHT_STUDIO_TOKENS, NIGHT_STUDIO_CONTRAST_PAIRS, assertNightStudioContrast, contrastRatio } from "./tokens";
export { evaluateCodingChallenge, runCode, CODING_CHALLENGES } from "./codingLabEngine";
export { keplerPeriodYears, lunarPhase, lookupConstellation } from "./astronomyEngine";
export { structuresForLayer, lookupOrganelle, scoreDiagnostic } from "./anatomyEngine";

const Hub = lazy(() => import("./NightStudioCodingScienceHub"));

type HubProps = {
  studioId?: "coding-lab" | "astronomy" | "anatomy-biology" | string | null;
  subscriptionTier?: "demo" | "standard" | "premium" | "pro";
  onBack?: () => void;
  hideBack?: boolean;
};

export function NightStudioCodingScienceHub(props: HubProps) {
  return React.createElement(
    Suspense,
    { fallback: React.createElement(CodingScienceSkeleton) },
    React.createElement(Hub, props),
  );
}

export default NightStudioCodingScienceHub;
