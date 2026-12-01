import AsyncStorage from "@react-native-async-storage/async-storage";
import { normalizeJourney, type Journey } from "../../app/_lib/journeyModel";
import { withStorageLock } from "../storage/withStorageLock";

export function updateStoredJourney(key: string, change: (journey: Journey) => Journey): Promise<Journey> {
  return withStorageLock(key, async () => {
    const raw = await AsyncStorage.getItem(key);
    const current = normalizeJourney(raw ? JSON.parse(raw) : null);
    const next = change(current);
    if (next !== current) await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
}
