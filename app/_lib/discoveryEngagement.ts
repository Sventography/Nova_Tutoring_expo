import { GUEST_META_KEY } from "./guestWallet";

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export type DiscoveryStreakState = {
  count: number;
  lastDate: string | null;
};

export function emptyDiscoveryStreak(): DiscoveryStreakState {
  return { count: 0, lastDate: null };
}

export function discoveryStreakKey(owner: string | null): string {
  return "@nova/discover/streak.v1/" + (owner === null ? "guest" : "account/" + encodeURIComponent(owner));
}

export function discoveryOpenedKey(owner: string | null): string {
  return "@nova/discover/opened.v1/" + (owner === null ? "guest" : "account/" + encodeURIComponent(owner));
}

/** Local calendar date, YYYY-MM-DD, using the device timezone. */
export function localDateKey(date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function shiftLocalDate(dateKey: string, days: number): string {
  const match = DATE_KEY.exec(dateKey);
  if (!match || !Number.isInteger(days)) throw new Error("Invalid date");
  const shifted = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days);
  return localDateKey(shifted);
}

export function normalizeDiscoveryStreak(value: unknown): DiscoveryStreakState {
  if (!value || typeof value !== "object") return emptyDiscoveryStreak();
  const raw = value as Partial<DiscoveryStreakState>;
  const count = Math.floor(Number(raw.count));
  const lastDate = typeof raw.lastDate === "string" && DATE_KEY.test(raw.lastDate) ? raw.lastDate : null;
  const safeCount = Number.isFinite(count) && count > 0 && lastDate ? count : 0;
  return {
    count: safeCount,
    lastDate: safeCount > 0 ? lastDate : null,
  };
}

export function normalizeOpened(value: unknown, allowed: ReadonlySet<string>): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === "string" && allowed.has(id)))];
}

/** Streak still showing before today's visit, or 0 after a missed day. */
export function visibleDiscoveryStreak(state: DiscoveryStreakState, today: string): number {
  const current = normalizeDiscoveryStreak(state);
  if (!current.lastDate || current.count <= 0) return 0;
  if (current.lastDate === today || current.lastDate === shiftLocalDate(today, -1)) return current.count;
  return 0;
}

export type StreakAdvance = {
  state: DiscoveryStreakState;
  changed: boolean;
};

/**
 * The first visit on a local date advances the count. A missed day resets it.
 */
export function advanceDiscoveryStreak(state: DiscoveryStreakState, today: string): StreakAdvance {
  if (!DATE_KEY.test(today)) throw new Error("Invalid date");
  const current = normalizeDiscoveryStreak(state);
  if (current.lastDate && current.lastDate >= today) {
    return { state: current, changed: false };
  }
  const count = current.lastDate === shiftLocalDate(today, -1) ? current.count + 1 : 1;
  return {
    state: { count, lastDate: today },
    changed: true,
  };
}

type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};
type Progress = { opened: string[]; streak: DiscoveryStreakState };

async function readProgress(storage: Storage, owner: string | null, allowed: ReadonlySet<string>): Promise<Progress> {
  const [streakRaw, openedRaw] = await Promise.all([
    storage.getItem(discoveryStreakKey(owner)), storage.getItem(discoveryOpenedKey(owner)),
  ]);
  const stored = streakRaw ? JSON.parse(streakRaw) : null;
  let streak = normalizeDiscoveryStreak(stored);
  if (owner === null && (!stored || (typeof stored === "object" && "coinsAwarded" in stored))) {
    // One earlier guest format stored the streak in a receipt. Read only its date and count.
    const historical = await storage.getItem(GUEST_META_KEY);
    if (historical) {
      let receipt;
      try { receipt = JSON.parse(historical); } catch { /* Pre-version wallets had no receipt. */ }
      const prior = normalizeDiscoveryStreak(receipt?.walletVersion === 1 ? receipt.discovery : null);
      if (prior.lastDate && (!streak.lastDate || prior.lastDate >= streak.lastDate)) streak = prior;
    }
  }
  return { streak, opened: normalizeOpened(openedRaw ? JSON.parse(openedRaw) : null, allowed) };
}

const visits = new Map<string, Promise<Progress>>();
function inVisitOrder(key: string, action: () => Promise<Progress>): Promise<Progress> {
  const locks = (globalThis.navigator as {
    locks?: { request<T>(name: string, task: () => Promise<T>): Promise<T> };
  } | undefined)?.locks;
  if (locks) return locks.request(key, action);
  const task = Promise.resolve(visits.get(key)).catch(() => undefined).then(action);
  visits.set(key, task);
  const done = () => { if (visits.get(key) === task) visits.delete(key); };
  void task.then(done, done);
  return task;
}

export function readDiscoveryProgress(storage: Storage, owner: string | null, allowed: ReadonlySet<string>) {
  return inVisitOrder(discoveryStreakKey(owner), () => readProgress(storage, owner, allowed));
}

export function recordDiscoveryOpen(
  storage: Storage, owner: string | null, id: string, allowed: ReadonlySet<string>,
  date: string, isCurrent: () => boolean,
): Promise<Progress> {
  const key = discoveryStreakKey(owner);
  return inVisitOrder(key, async () => {
    if (!allowed.has(id)) throw Error("Unknown discovery.");
    if (!isCurrent()) throw Error("Discovery session changed.");
    const { streak, opened } = await readProgress(storage, owner, allowed);
    const next = advanceDiscoveryStreak(streak, date);
    if (!isCurrent()) throw Error("Discovery session changed.");
    if (next.changed) await storage.setItem(key, JSON.stringify(next.state));
    if (opened.includes(id)) return { streak: next.state, opened };
    const nextOpened = [...opened, id];
    if (!isCurrent()) throw Error("Discovery session changed.");
    await storage.setItem(discoveryOpenedKey(owner), JSON.stringify(nextOpened));
    return { streak: next.state, opened: nextOpened };
  });
}

export function surpriseDiscovery<T extends { id: string }>(
  catalog: readonly T[],
  seen: ReadonlySet<string>,
  random: () => number = Math.random,
): T | undefined {
  if (!catalog.length) return undefined;
  const fresh = catalog.filter((item) => !seen.has(item.id));
  const pool = fresh.length ? fresh : catalog;
  const roll = random();
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor((Number.isFinite(roll) ? roll : 0) * pool.length)));
  return pool[index];
}
