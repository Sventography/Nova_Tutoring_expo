import React, { Suspense, lazy } from "react";
import { NightStudioVisualArtsHubSkeleton } from "./NightStudioVisualArtsHub";

export { VISUAL_ARTS_STUDIO_MODULES } from "./registry";
export type { VisualArtsStudioId, VisualArtsStudioModule } from "./registry";
export { NightStudioVisualArtsHubSkeleton };

const Hub = lazy(() => import("./NightStudioVisualArtsHub"));

/** Lazy-loadable Wave 2 hub. Skeleton uses the Black & Gold tokens. */
export function NightStudioVisualArtsHub() {
  return React.createElement(
    Suspense,
    { fallback: React.createElement(NightStudioVisualArtsHubSkeleton) },
    React.createElement(Hub),
  );
}

export default NightStudioVisualArtsHub;
