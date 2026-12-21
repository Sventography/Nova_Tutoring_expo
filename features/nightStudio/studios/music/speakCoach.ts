import { voiceCoachingUnlocked, type SubscriptionTier } from "../types";

export async function speakCoachLine(text: string, tier: SubscriptionTier, enabled: boolean): Promise<boolean> {
  if (!enabled || !voiceCoachingUnlocked(tier) || !text.trim()) return false;
  try {
    const Speech = await import("expo-speech");
    Speech.stop();
    Speech.speak(text, { rate: 0.96, pitch: 1.0 });
    return true;
  } catch {
    return false;
  }
}

export function stopCoachSpeech(): void {
  void import("expo-speech")
    .then((Speech) => Speech.stop())
    .catch(() => {});
}
