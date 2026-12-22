import { lazy } from "react";

export { MUSIC_STUDIO_MODULES } from "./registry";
export type { NightStudioModuleMeta, SubscriptionTier } from "../types";

/** Lazy hub so Night Studio can drop this in after PR #78 without slowing the tab. */
export const NightStudioMusicHub = lazy(() => import("./NightStudioMusicHub"));

export default NightStudioMusicHub;
