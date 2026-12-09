import AsyncStorage from "@react-native-async-storage/async-storage";

/** Display cache only. Never store consent, quota, purchases, or wallet balances here. */
export const CONTENT_CACHE_PREFIX = "@nova/content-cache/v1/";

const BLOCKED = /consent|entitlement|usage|quota|purchase|subscription|wallet|coin/i;
const MAX_CHARS = 180_000;

export type ContentKind = "ask-transcript" | "daily-quest-board" | "quiz-question" | "riddle-pair";

type Entry<T> = { v: T; exp: number };

const memory = new Map<string, Entry<unknown>>();

export function contentCacheOwnerPrefix(owner: string): string {
  return CONTENT_CACHE_PREFIX + encodeURIComponent(owner) + "/";
}

export function contentCacheKey(owner: string, kind: ContentKind, id = ""): string {
  const scope = String(owner || "").trim();
  if (!scope || /[/\s]/.test(scope) || BLOCKED.test(scope) || BLOCKED.test(kind) || BLOCKED.test(id)) {
    throw new Error("Refusing to cache this value.");
  }
  return contentCacheOwnerPrefix(scope) + kind + (id ? "/" + encodeURIComponent(id) : "");
}

export function ttlUntilLocalMidnight(now = new Date()): number {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return Math.max(60_000, next.getTime() - now.getTime());
}

function acceptKey(key: string) {
  if (!key.startsWith(CONTENT_CACHE_PREFIX) || BLOCKED.test(key)) {
    throw new Error("Refusing to cache this value.");
  }
}

async function loadEntry<T>(key: string): Promise<Entry<T> | null> {
  const cached = memory.get(key) as Entry<T> | undefined;
  if (cached) return cached;
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  const parsed = JSON.parse(raw) as Entry<T>;
  if (!parsed || typeof parsed.exp !== "number" || !("v" in parsed)) return null;
  memory.set(key, parsed);
  return parsed;
}

export async function readContent<T>(key: string, now = Date.now()): Promise<{ value: T; fresh: boolean } | null> {
  acceptKey(key);
  try {
    const entry = await loadEntry<T>(key);
    if (!entry) return null;
    return { value: entry.v, fresh: entry.exp > now };
  } catch {
    return null;
  }
}

export async function writeContent<T>(key: string, value: T, ttlMs: number, now = Date.now()): Promise<void> {
  acceptKey(key);
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error("Cache expiry is invalid.");
  const entry: Entry<T> = { v: value, exp: now + ttlMs };
  const raw = JSON.stringify(entry);
  if (raw.length > MAX_CHARS) throw new Error("Cached value is too large.");
  memory.set(key, entry);
  await AsyncStorage.setItem(key, raw);
}

export async function deleteContent(key: string): Promise<void> {
  acceptKey(key);
  memory.delete(key);
  await AsyncStorage.removeItem(key);
}

export async function clearOwnerContentCache(owner: string): Promise<void> {
  const prefix = contentCacheOwnerPrefix(owner);
  for (const key of [...memory.keys()]) {
    if (key.startsWith(prefix)) memory.delete(key);
  }
  const keys = await AsyncStorage.getAllKeys();
  const owned = keys.filter(key => key.startsWith(prefix));
  if (owned.length) await AsyncStorage.multiRemove(owned);
}

const inflight = new Map<string, Promise<unknown>>();

/** Share one network call across identical callers that start before it finishes. */
export function coalesceRequests<T>(key: string, task: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const pending = task().finally(() => {
    if (inflight.get(key) === pending) inflight.delete(key);
  });
  inflight.set(key, pending);
  return pending;
}
