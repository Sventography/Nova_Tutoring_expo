export const CAMPFIRE_LOG_PRICE = 40;

export type CampfireResolved = {
  streak: number;
  logsHeld: number;
  protectedDay: string | null;
  best: number;
};

export type CampfireView = {
  status: "ready" | "applied" | "duplicate" | "held" | "insufficient" | "unavailable" | "closed";
  streak: number;
  logsHeld: number;
  best: number;
  flame: number;
  balance: number | null;
};

function dayNumber(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

function fromNumber(day: number) {
  return new Date(day * 86400000).toISOString().slice(0, 10);
}

/**
 * Consecutive kept days, ending today or yesterday.
 * One held log covers exactly one missed day and is spent when that gap is bridged.
 */
export function resolveCampfire(
  keptDays: readonly string[],
  today: string,
  logsHeld: number,
  protectedDay: string | null,
  best = 0,
): CampfireResolved {
  const kept = new Set(keptDays.filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today));
  let held = logsHeld > 0 ? 1 : 0;
  let shield = protectedDay && /^\d{4}-\d{2}-\d{2}$/.test(protectedDay) && protectedDay <= today ? protectedDay : null;
  const todayN = dayNumber(today);
  const anchor = kept.has(today) ? todayN : todayN - 1;
  const isKept = (day: number) => kept.has(fromNumber(day));

  let cursor = anchor;
  if (!isKept(cursor)) {
    if (held > 0 && !shield && isKept(cursor - 1)) {
      shield = fromNumber(cursor);
      held = 0;
      cursor -= 1;
    } else if (shield === fromNumber(cursor) && isKept(cursor - 1)) {
      cursor -= 1;
    } else {
      return { streak: 0, logsHeld: held, protectedDay: shield, best: Math.max(best, 0) };
    }
  }

  let streak = 0;
  while (isKept(cursor)) {
    streak += 1;
    const prev = cursor - 1;
    if (isKept(prev)) cursor = prev;
    else if (shield === fromNumber(prev) && isKept(prev - 1)) cursor = prev - 1;
    else if (held > 0 && !shield && isKept(prev - 1)) {
      shield = fromNumber(prev);
      held = 0;
      cursor = prev - 1;
    } else break;
  }
  return { streak, logsHeld: held, protectedDay: shield, best: Math.max(best, streak) };
}

export function flameForStreak(streak: number) {
  if (streak <= 0) return 0;
  if (streak === 1) return 1;
  if (streak < 4) return 2;
  if (streak < 7) return 3;
  if (streak < 14) return 4;
  return 5;
}

export function campfireVisible(view: Pick<CampfireView, "status" | "streak" | "logsHeld">) {
  return view.status !== "closed" && view.status !== "unavailable" && (view.streak > 0 || view.logsHeld > 0);
}

export function campfireLogKey(userId: string, serial: number) {
  return `campfire-log:${userId}:${serial}`;
}

function integer(value: unknown, low: number, high: number) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= low && value <= high;
}

export function parseCampfire(raw: unknown): CampfireView {
  if (!raw || typeof raw !== "object") throw Error("Campfire could not be read.");
  const row = raw as Record<string, unknown>;
  if (row.status === "closed") return { status: "closed", streak: 0, logsHeld: 0, best: 0, flame: 0, balance: null };
  if (row.status === "unavailable") return { status: "unavailable", streak: 0, logsHeld: 0, best: 0, flame: 0, balance: null };
  const known = new Set(["ready", "applied", "duplicate", "held", "insufficient"]);
  if (!known.has(String(row.status))) throw Error("Campfire could not be read.");
  if (!integer(row.streak, 0, 100000) || !integer(row.logs_held, 0, 1) || !integer(row.best, 0, 100000)) {
    throw Error("Campfire could not be read.");
  }
  if (row.flame !== flameForStreak(row.streak as number)) throw Error("Campfire could not be read.");
  const balance = row.balance;
  if (typeof balance !== "number" || !Number.isSafeInteger(balance) || balance < 0) throw Error("Campfire could not be read.");
  if ("coins" in row || "price" in row) throw Error("Campfire could not be read.");
  return {
    status: row.status as CampfireView["status"],
    streak: row.streak as number,
    logsHeld: row.logs_held as number,
    best: row.best as number,
    flame: flameForStreak(row.streak as number),
    balance,
  };
}
