import AsyncStorage from "@react-native-async-storage/async-storage";
import { getAll as getQuizHistory } from "../_lib/quizHistory";
import { getFocusMistakes } from "../_lib/focusPractice";
import { loadJournalLocal } from "../_lib/journalStorage";
import { readPractice } from "../../features/parentCorner/activityStore";
import { journalMoments, dailyQuestsFromStorage, streakFromStorage, summarizeWeek, type WeeklySummary } from "../../features/parentCorner/summary";

export async function loadWeeklySummary(owner: string, now = new Date()): Promise<WeeklySummary> {
  const [quizzes, focus, journal, activity, meta, logs, storedKeys] = await Promise.all([
    getQuizHistory(owner).catch(() => []),
    getFocusMistakes(owner).catch(() => []),
    loadJournalLocal(owner).then(result => journalMoments(result.notes)).catch(() => []),
    readPractice(owner).catch(() => []),
    AsyncStorage.getItem(`@nova/streak.meta.user.${owner}.v1`).catch(() => null),
    AsyncStorage.getItem(`@nova/streak.logs.user.${owner}.v1`).catch(() => null),
    AsyncStorage.getAllKeys().catch(() => [] as string[]),
  ]);
  const questKeys = storedKeys.filter(key => key.startsWith(`@nova/dailyQuests.v1:${owner}:`));
  const questPairs = questKeys.length ? await AsyncStorage.multiGet(questKeys).catch(() => [] as [string, string | null][]) : [];
  return summarizeWeek({
    now,
    quizzes,
    focus,
    journalUpdatedAt: journal,
    activity,
    streak: streakFromStorage(meta, logs),
    dailyQuests: dailyQuestsFromStorage(
      questPairs.filter((pair): pair is [string, string] => typeof pair[1] === "string").map(([key, value]) => ({ key, value })),
      owner,
    ),
  });
}
