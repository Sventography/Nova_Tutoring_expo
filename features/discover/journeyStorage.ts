import AsyncStorage from "@react-native-async-storage/async-storage";
import { normalizeJourney, type Journey } from "../../app/_lib/journeyModel";

const queues = new Map<string, Promise<Journey>>();

export function updateStoredJourney(key: string, change: (journey: Journey) => Journey): Promise<Journey> {
  async function edit() {
    const raw = await AsyncStorage.getItem(key);
    const current = normalizeJourney(raw ? JSON.parse(raw) : null);
    const next = change(current);
    if (next !== current) await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  }
  const locks = (globalThis.navigator as {
    locks?: { request<T>(name: string, task: () => Promise<T>): Promise<T> };
  } | undefined)?.locks;
  if (locks) return locks.request(key, edit);
  // Native screens can unmount and remount while a save is pending.
  const task = Promise.resolve(queues.get(key)).catch(() => undefined).then(edit);
  queues.set(key, task);
  const done = () => { if (queues.get(key) === task) queues.delete(key); };
  void task.then(done, done);
  return task;
}
