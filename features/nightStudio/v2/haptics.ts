import { Platform } from "react-native";

type HapticKind = "selection" | "success" | "warning" | "impact";

/** Guarded Night Studio haptics. Web and test environments stay silent. */
export async function nightStudioHaptic(kind: HapticKind = "selection"): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const Haptics = await import("expo-haptics");
    if (kind === "success") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    }
    if (kind === "warning") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    if (kind === "impact") {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      return;
    }
    await Haptics.selectionAsync();
  } catch {
    // Missing haptics engines must never block a studio action.
  }
}
