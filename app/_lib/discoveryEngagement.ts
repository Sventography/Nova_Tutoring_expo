export const DISCOVERY_STREAK_COINS = 5;

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export type DiscoveryStreakState = {
  count: number;
  lastDate: string | null;
  coinsAwarded: number;
};

export function emptyDiscoveryStreak(): DiscoveryStreakState {
  return { count: 0, lastDate: null, coinsAwarded: 0 };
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

/** The registered wallet uses the server's America/New_York reward day. */
export function discoveryDayKey(owner: string | null, date = new Date()): string {
  if (!owner) return localDateKey(date);
  const fields = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => fields.find(field => field.type === type)!.value;
  return [part("year"), part("month"), part("day")].join("-");
}

export function confirmedDiscoveryStreak(data: unknown): DiscoveryStreakState {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !Number.isSafeInteger(row.streak_count) || row.streak_count < 1 ||
      typeof row.last_local_date !== "string" || !DATE_KEY.test(row.last_local_date) ||
      typeof row.awarded !== "boolean" || row.coins_awarded !== (row.awarded ? DISCOVERY_STREAK_COINS : 0)) {
    throw Error("No confirmed Discovery reward.");
  }
  // A duplicate is the receipt for a previously applied award, including a lost reply.
  return { count: row.streak_count, lastDate: row.last_local_date, coinsAwarded: DISCOVERY_STREAK_COINS };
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
  const coins = Math.floor(Number(raw.coinsAwarded));
  const lastDate = typeof raw.lastDate === "string" && DATE_KEY.test(raw.lastDate) ? raw.lastDate : null;
  const safeCount = Number.isFinite(count) && count > 0 && lastDate ? count : 0;
  return {
    count: safeCount,
    lastDate: safeCount > 0 ? lastDate : null,
    coinsAwarded: safeCount > 0 && Number.isFinite(coins) && coins > 0 ? coins : 0,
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
  awarded: boolean;
  changed: boolean;
};

/**
 * One claim per local date. Yesterday continues the count; any older date
 * starts again at 1. Repeating today does not award coins again.
 */
export function advanceDiscoveryStreak(state: DiscoveryStreakState, today: string): StreakAdvance {
  if (!DATE_KEY.test(today)) throw new Error("Invalid date");
  const current = normalizeDiscoveryStreak(state);
  if (current.lastDate && current.lastDate >= today) {
    return { state: current, awarded: false, changed: false };
  }
  const count = current.lastDate === shiftLocalDate(today, -1) ? current.count + 1 : 1;
  return {
    state: { count, lastDate: today, coinsAwarded: DISCOVERY_STREAK_COINS },
    awarded: true,
    changed: true,
  };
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
