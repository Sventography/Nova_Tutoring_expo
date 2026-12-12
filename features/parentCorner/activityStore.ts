import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  appendPractice,
  isAccountOwner,
  parentCornerActivityKey,
  sanitizePracticeEvent,
  type PracticeEvent,
} from "./activity";

export async function readPractice(owner: string): Promise<PracticeEvent[]> {
  if (!isAccountOwner(owner)) return [];
  const raw = await AsyncStorage.getItem(parentCornerActivityKey(owner));
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  return parsed.map(item => sanitizePracticeEvent(item)).filter((item): item is PracticeEvent => item !== null);
}

export async function recordPractice(owner: string | null | undefined, input: unknown): Promise<void> {
  try {
    if (!isAccountOwner(owner)) return;
    const event = sanitizePracticeEvent(input);
    if (!event) return;
    const key = parentCornerActivityKey(owner);
    const raw = await AsyncStorage.getItem(key);
    let current: PracticeEvent[] = [];
    if (raw) {
      let parsed: unknown;
      try { parsed = JSON.parse(raw); } catch { return; }
      if (!Array.isArray(parsed)) return;
      current = parsed.map(item => sanitizePracticeEvent(item)).filter((item): item is PracticeEvent => item !== null);
    }
    await AsyncStorage.setItem(key, JSON.stringify(appendPractice(current, event)));
  } catch {
    // A progress note is optional and must not interrupt learning.
  }
}
