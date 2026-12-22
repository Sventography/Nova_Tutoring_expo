import React, { Suspense, lazy } from "react";
import { NightStudioVisualArtsHubSkeleton } from "./studioUi";
import type { VisualArtsStudioId } from "./registry";
import type { SubscriptionTier } from "../types";

export { VISUAL_ARTS_STUDIO_MODULES } from "./registry";
export type { VisualArtsStudioId, VisualArtsStudioModule } from "./registry";
export { NightStudioVisualArtsHubSkeleton };

const Hub = lazy(() => import("./NightStudioVisualArtsHub"));

type HubProps = {
  studioId?: VisualArtsStudioId | string | null;
  subscriptionTier?: SubscriptionTier;
  onBack?: () => void;
  hideBack?: boolean;
};

/** Lazy-loadable Wave 2 hub. Skeleton uses the Black & Gold tokens. */
export function NightStudioVisualArtsHub(props: HubProps) {
  return React.createElement(
    Suspense,
    { fallback: React.createElement(NightStudioVisualArtsHubSkeleton) },
    React.createElement(Hub, props),
  );
}

export default NightStudioVisualArtsHub;
