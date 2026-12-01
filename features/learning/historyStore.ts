import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../app/lib/supabase";

type HistoryKind = "quizHistory" | "focusPractice";
type Owner = string | null;

function keyFor(kind: HistoryKind, owner: Owner) {
  return `@nova/${kind}.v1:${owner ?? "guest"}`;
}

async function currentOwner(): Promise<Owner> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data?.session === null) return null;
  if (!data?.session?.user?.id) throw new Error("Learning history owner is unavailable.");
  return data.session.user.id;
}

const queues = new Map<string, Promise<unknown>>();
function run<T>(key: string, task: (key: string) => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(() => task(key));
  queues.set(key, next);
  return next.finally(() => { if (queues.get(key) === next) queues.delete(key); });
}

// Calls from older screens resolve their owner at entry. Account deletion waits
// for any such operations already resolving an identity before removing its keys.
const resolving = new Set<Promise<unknown>>();
export function withLearningHistory<T>(
  kind: HistoryKind, expectedOwner: Owner | undefined, task: (key: string) => Promise<T>
): Promise<T> {
  if (expectedOwner !== undefined) {
    return run(keyFor(kind, expectedOwner), async key => {
      if (await currentOwner() !== expectedOwner) throw new Error("The active account changed.");
      return task(key);
    });
  }
  const pending = currentOwner().then(owner => run(keyFor(kind, owner), task));
  resolving.add(pending);
  return pending.finally(() => { resolving.delete(pending); });
}

export async function clearLearningHistoryOwner(owner: string): Promise<void> {
  if (!owner || owner === "guest") throw new Error("Missing account id.");
  await Promise.allSettled([...resolving]);
  await Promise.all((["quizHistory", "focusPractice"] as const).map(kind =>
    run(keyFor(kind, owner), key => AsyncStorage.removeItem(key))
  ));
}

export async function readLearningHistory(key: string): Promise<unknown[]> {
  const raw = await AsyncStorage.getItem(key);
  if (raw === null) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("Learning history could not be read."); }
  if (!Array.isArray(parsed)) throw new Error("Learning history could not be read.");
  return parsed;
}
