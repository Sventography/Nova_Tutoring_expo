import AsyncStorage from "@react-native-async-storage/async-storage";
import { duelKey, sanitizeDuelResult, type DuelResult } from "./duel";

const MAX_DUELS = 20;

export async function readDuels(owner: string | null | undefined): Promise<DuelResult[]> {
  if (!owner) return [];
  const raw = await AsyncStorage.getItem(duelKey(owner));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(item => sanitizeDuelResult(item)).filter((item): item is DuelResult => item !== null);
  } catch {
    return [];
  }
}

export async function saveDuel(owner: string, result: DuelResult): Promise<void> {
  const clean = sanitizeDuelResult(result);
  if (!clean) return;
  const current = await readDuels(owner);
  await AsyncStorage.setItem(duelKey(owner), JSON.stringify([clean, ...current].slice(0, MAX_DUELS)));
}
