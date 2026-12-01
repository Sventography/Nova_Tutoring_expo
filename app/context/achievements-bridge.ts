import { useAchievements } from "@/context/AchievementsContext";
import { useCallback } from "react";

export function useAchieve() {
  const { devUnlockAchievement, unlocked } = useAchievements();
  return {
    unlock: useCallback(
      (id: string) => devUnlockAchievement?.(id),
      [devUnlockAchievement]
    ),
    isUnlocked: useCallback((id: string) => unlocked[id] !== undefined, [unlocked]),
  };
}
