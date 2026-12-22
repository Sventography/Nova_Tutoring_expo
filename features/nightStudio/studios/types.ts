/** Shared Night Studio Wave 1 types. Safe to import from the hub and future studio packs. */

export type SubscriptionTier = "demo" | "standard" | "premium" | "pro";

export type NightStudioModuleId = "learn-to-sing" | "guitar-ukulele" | "piano";

export type NightStudioModuleMeta = {
  id: NightStudioModuleId;
  title: string;
  summary: string;
  teachFocus: string;
};

export function voiceCoachingUnlocked(tier: SubscriptionTier): boolean {
  return tier === "premium" || tier === "pro";
}

export function coachingDepth(tier: SubscriptionTier): "preview" | "text" | "voice" {
  if (tier === "demo") return "preview";
  if (tier === "standard") return "text";
  return "voice";
}
