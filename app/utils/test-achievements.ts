import { quizFinished } from "./achievements-bridge";

export async function runAchievementBridgeSmokeTest(): Promise<void> {
  if (!__DEV__) return;
  await quizFinished(20, 300, 20);
}

