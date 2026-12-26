import AsyncStorage from "@react-native-async-storage/async-storage";
import { withStorageLock } from "../storage/withStorageLock";

export const labIds = [
  "guitar",
  "piano",
  "painting",
  "astronomy",
  "film",
  "writing",
  "singing",
  "anatomy",
  "coding",
] as const;
export type LabId = (typeof labIds)[number];
export const labKey = (owner: string | null, id: LabId) =>
  "@nova/practice/v1/" + (owner ? "account/" + encodeURIComponent(owner) : "guest") + "/" + id;

const erased = new Map<string, number>();
export async function clearLabs(owner: string) {
  await Promise.all(
    labIds.map((id) => {
      const key = labKey(owner, id);
      erased.set(key, (erased.get(key) ?? 0) + 1);
      return withStorageLock(key, () => AsyncStorage.removeItem(key));
    }),
  );
}

type SaveState = "saved" | "saving" | "retry";
type Fields = Record<string, unknown>;
function decode(raw: string | null): Fields {
  if (raw === null) return {};
  const data = JSON.parse(raw);
  if (data?.schema !== 1 || !data.fields || typeof data.fields !== "object" || Array.isArray(data.fields))
    throw Error("Unknown studio save.");
  return data.fields;
}

// One snapshot per owner and lab. Only explicitly selected fields are stored.
// No permissions, images, audio, account tokens or wallet state enter this store.
export async function openLab(owner: string | null, id: LabId) {
  const key = labKey(owner, id);
  const generation = erased.get(key);
  let previous = await withStorageLock(key, () => AsyncStorage.getItem(key));
  let fields = decode(previous);
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((fn) => fn());
  let status: SaveState = "saved";
  let running: Promise<boolean> | undefined;
  let revision = 0;
  let saved = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function write() {
    try {
      while (saved !== revision) {
        const now = revision;
        const next = JSON.stringify({ schema: 1, fields });
        await withStorageLock(key, async () => {
          const disk = await AsyncStorage.getItem(key);
          if (generation !== erased.get(key) || disk !== previous) throw Error("Studio changed elsewhere.");
          await AsyncStorage.setItem(key, next);
          previous = next;
        });
        saved = now;
      }
      status = "saved";
      return true;
    } catch {
      status = "retry";
      return false;
    } finally {
      running = undefined;
      notify();
    }
  }
  function flush(): Promise<boolean> {
    clearTimeout(timer);
    timer = undefined;
    if (running) return running;
    if (revision === saved) return Promise.resolve(true);
    running = write();
    return running;
  }
  function replace(next: Fields) {
    fields = next;
    revision++;
    status = "saving";
    // Continuous typing must still hit disk between keystrokes.
    if (!timer && !running) timer = setTimeout(flush, 180);
    notify();
  }
  return {
    id,
    flush,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    status: () => status,
    read: (name: string) => fields[name],
    put(name: string, value: unknown) {
      if (!Object.is(fields[name], value)) replace({ ...fields, [name]: value, touched: Date.now() });
    },
    discardUnsaved() {
      if (status !== "retry" || running) return;
      fields = decode(previous);
      revision = saved;
      status = "saved";
      notify();
    },
    async reset() {
      const before = fields;
      replace({});
      if (await flush()) return true;
      // A failed deletion must not turn a later draft retry into a deletion.
      fields = before;
      revision++;
      notify();
      return false;
    },
  };
}
export type LabStore = Awaited<ReturnType<typeof openLab>>;
