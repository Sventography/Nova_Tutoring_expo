import { useAchievements } from "../context/AchievementsContext";

export function useAchievementBridge() {
  const A = useAchievements();
  return {
    recordAsk: () => A.onAskQuestion?.(),
    // Voice input is not shipped, so it has no achievement event to record.
    recordVoice: () => undefined,
    recordQuiz: (scorePct: number, subject?: string) =>
      A.onQuizFinished(scorePct, subject ?? ""),
    recordBrainteasersPair: (bothCorrect: boolean) => {
      if (bothCorrect) A.onBrainPairCompleted?.();
    },
    // Completed purchases are recorded by the verified purchase event handler.
    recordFirstPurchase: () => undefined,
    // The context deliberately exposes unlock-by-id only as a dev helper.
    unlock: (id: string) => A.devUnlockAchievement?.(id),
  };
}
