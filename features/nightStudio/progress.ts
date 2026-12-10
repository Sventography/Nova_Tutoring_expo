import AsyncStorage from "@react-native-async-storage/async-storage";
import { withStorageLock } from "../storage/withStorageLock";
import { challengeById, INTERESTS, serveNight, type InterestId } from "../../app/_lib/nightCatalog";

export type StudioProgress = { tonight: InterestId[]; done: string[]; paid: string[]; served: Record<string, string> };

export const studioKey = (owner: string | null) =>
  "@nova/night-studio/v2/" + (owner ? "account/" + encodeURIComponent(owner) : "guest");

export async function readStudio(key: string): Promise<StudioProgress> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return { tonight: [], done: [], paid: [], served: {} };
  let data: Partial<StudioProgress>;
  try {
    data = JSON.parse(raw) as Partial<StudioProgress>;
  } catch {
    return { tonight: [], done: [], paid: [], served: {} };
  }
  if (!data || typeof data !== "object") {
    return { tonight: [], done: [], paid: [], served: {} };
  }
  const tonight = [...new Set(data.tonight ?? [])].filter(id => INTERESTS.some(i => i.id === id)).slice(0, 3);
  const done = [...new Set(data.done ?? [])].filter(id => Boolean(challengeById(id)));
  const paid = [...new Set(data.paid ?? [])].filter(id => done.includes(id));
  return { tonight, done, paid, served: serveNight(tonight, done, data.served ?? {}) };
}

export function updateStudio(key: string, update: (current: StudioProgress) => StudioProgress) {
  return withStorageLock(key, async () => {
    const next = update(await readStudio(key));
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
}
