import React, { Suspense, lazy } from "react";
import { CodingScienceSkeleton } from "./studioUi";

export { CODING_SCIENCE_STUDIO_MODULES } from "./registry";
export type { CodingScienceStudioModule } from "./registry";
export { NIGHT_STUDIO_TOKENS, NIGHT_STUDIO_CONTRAST_PAIRS, assertNightStudioContrast, contrastRatio } from "./tokens";
export { evaluateCodingChallenge, runCode, CODING_CHALLENGES } from "./codingLabEngine";
export { keplerPeriodYears, lunarPhase, lookupConstellation } from "./astronomyEngine";
export { structuresForLayer, lookupOrganelle, scoreDiagnostic } from "./anatomyEngine";

const Hub = lazy(() => import("./NightStudioCodingScienceHub"));

export function NightStudioCodingScienceHub() {
  return React.createElement(
    Suspense,
    { fallback: React.createElement(CodingScienceSkeleton) },
    React.createElement(Hub),
  );
}

export default NightStudioCodingScienceHub;
