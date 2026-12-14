import AsyncStorage from "@react-native-async-storage/async-storage";
import { withStorageLock } from "../storage/withStorageLock";
import { challengeById, INTERESTS, serveNight, type InterestId } from "../../app/_lib/nightCatalog";

export type StudioProgress = { tonight: InterestId[]; done: string[]; paid: string[]; served: Record<string, string> };

export const studioKey = (owner: string | null) =>
  "@nova/night-studio/v2/" + (owner ? "account/" + encodeURIComponent(owner) : "guest");

function emptyStudio(): StudioProgress {
  return { tonight: [], done: [], paid: [], served: {} };
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isServedMap(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every((item) => typeof item === "string");
}

export async function readStudio(key: string): Promise<StudioProgress> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return emptyStudio();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("Could not read tonight.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Could not read tonight.");
  }
  const record = data as Partial<StudioProgress>;
  const tonight = record.tonight ?? [];
  const done = record.done ?? [];
  const paid = record.paid ?? [];
  const served = record.served ?? {};
  // A missing field can be empty. A field of the wrong type must not throw later
  // or be rewritten as a blank night.
  if (!isStringList(tonight) || !isStringList(done) || !isStringList(paid) || !isServedMap(served)) {
    throw new Error("Could not read tonight.");
  }
  const tonightIds = [...new Set(tonight)].filter((id): id is InterestId => INTERESTS.some(i => i.id === id)).slice(0, 3);
  const doneIds = [...new Set(done)].filter(id => Boolean(challengeById(id)));
  const paidIds = [...new Set(paid)].filter(id => doneIds.includes(id));
  return { tonight: tonightIds, done: doneIds, paid: paidIds, served: serveNight(tonightIds, doneIds, served) };
}

export function updateStudio(key: string, update: (current: StudioProgress) => StudioProgress) {
  return withStorageLock(key, async () => {
    const next = update(await readStudio(key));
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
}
