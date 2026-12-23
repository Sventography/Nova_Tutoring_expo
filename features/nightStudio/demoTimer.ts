/** 10-minute Night Studio free demo clock. Starts only after a topic and a lesson. */

export const DEMO_LIMIT_SECONDS = 600;
export const MAX_HEARTBEAT_SECONDS = 60;

export type DemoClock = {
  started: boolean;
  startedAt: number | null;
  elapsedSeconds: number;
  topicId: string | null;
  lessonId: string | null;
  paused: boolean;
};

export type DemoStatusPayload = {
  elapsedSeconds?: number;
  remainingSeconds?: number;
  started?: boolean;
  expired?: boolean;
  subscribed?: boolean;
};

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function parseDemoStatusPayload(value: unknown): DemoStatusPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const remaining = asFiniteNumber(record.remainingSeconds) ?? asFiniteNumber(record.remaining_seconds);
  const used = asFiniteNumber(record.demoSecondsUsed)
    ?? asFiniteNumber(record.demo_seconds_used)
    ?? asFiniteNumber(record.elapsed_seconds)
    ?? asFiniteNumber(record.elapsedSeconds)
    ?? (remaining !== undefined ? DEMO_LIMIT_SECONDS - remaining : undefined);
  const remainingSeconds = remaining ?? (used !== undefined ? DEMO_LIMIT_SECONDS - used : undefined);
  const elapsedSeconds = used !== undefined
    ? Math.max(0, Math.min(DEMO_LIMIT_SECONDS, Math.floor(used)))
    : undefined;
  return {
    elapsedSeconds,
    remainingSeconds: remainingSeconds !== undefined
      ? Math.max(0, Math.min(DEMO_LIMIT_SECONDS, Math.floor(remainingSeconds)))
      : undefined,
    started: record.started === true || (elapsedSeconds !== undefined && elapsedSeconds > 0),
    expired: record.expired === true || (elapsedSeconds !== undefined && elapsedSeconds >= DEMO_LIMIT_SECONDS),
    subscribed: record.subscribed === true,
  };
}

export function heartbeatDeltas(localElapsed: number, lastAckedSeconds: number): number[] {
  const local = Number.isFinite(localElapsed) ? Math.max(0, Math.floor(localElapsed)) : 0;
  const acked = Number.isFinite(lastAckedSeconds) ? Math.max(0, Math.floor(lastAckedSeconds)) : 0;
  let pending = Math.max(0, Math.min(DEMO_LIMIT_SECONDS, local) - Math.min(DEMO_LIMIT_SECONDS, acked));
  const chunks: number[] = [];
  while (pending > 0) {
    const chunk = Math.min(MAX_HEARTBEAT_SECONDS, pending);
    chunks.push(chunk);
    pending -= chunk;
  }
  return chunks;
}

export function isActiveNightStudioEntitlement(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.status === "active") return true;
  if (typeof record.tier === "string" && record.tier !== "none" && record.tier.trim() !== "") return true;
  if (Array.isArray(record.sources)) {
    return record.sources.some((source) =>
      Boolean(source && typeof source === "object" && (source as { active?: unknown }).active === true));
  }
  return false;
}

export function emptyDemoClock(): DemoClock {
  return {
    started: false,
    startedAt: null,
    elapsedSeconds: 0,
    topicId: null,
    lessonId: null,
    paused: false,
  };
}

export function canStartDemo(topicSelected: boolean, lessonStarted: boolean): boolean {
  return topicSelected === true && lessonStarted === true;
}

export function startDemoClock(
  clock: DemoClock,
  topicId: string,
  lessonId: string,
  now: number,
): DemoClock {
  if (clock.started) return clock;
  if (!canStartDemo(Boolean(topicId), Boolean(lessonId))) return clock;
  if (!Number.isFinite(now) || now <= 0) return clock;
  return {
    started: true,
    startedAt: now,
    elapsedSeconds: 0,
    topicId,
    lessonId,
    paused: false,
  };
}

export function elapsedSeconds(clock: DemoClock, now: number): number {
  const stored = Number.isFinite(clock.elapsedSeconds) ? Math.max(0, Math.floor(clock.elapsedSeconds)) : 0;
  if (!clock.started || clock.paused === true || clock.startedAt == null || !Number.isFinite(now)) {
    return Math.min(DEMO_LIMIT_SECONDS, stored);
  }
  const wall = Math.max(0, Math.floor((now - clock.startedAt) / 1000));
  return Math.min(DEMO_LIMIT_SECONDS, Math.max(stored, wall));
}

export function remainingSeconds(clock: DemoClock, now: number): number {
  return Math.max(0, DEMO_LIMIT_SECONDS - elapsedSeconds(clock, now));
}

export function isDemoExpired(clock: DemoClock, now: number, subscribed = false): boolean {
  if (subscribed) return false;
  return clock.started && elapsedSeconds(clock, now) >= DEMO_LIMIT_SECONDS;
}

export function persistElapsed(clock: DemoClock, now: number): DemoClock {
  return { ...clock, elapsedSeconds: elapsedSeconds(clock, now) };
}

export function isDemoClockRunning(clock: DemoClock): boolean {
  return clock.started === true && clock.paused !== true && clock.startedAt != null && Number.isFinite(clock.startedAt);
}

/** Pause writes are only safe after a started clock is actually ticking. */
export function canPersistDemoPause(clock: DemoClock): boolean {
  return clock.started === true && isDemoClockRunning(clock);
}

/** Freeze elapsed time so browsing the hub does not spend the free demo. */
export function pauseDemoClock(clock: DemoClock, now: number): DemoClock {
  if (!clock.started) return clock;
  const paused = persistElapsed(clock, now);
  return { ...paused, startedAt: null, paused: true };
}

/** Resume a started clock after the learner re-enters a lesson or studio. */
export function resumeDemoClock(clock: DemoClock, now: number): DemoClock {
  if (!clock.started) return clock;
  if (!Number.isFinite(now) || now <= 0) return clock;
  if (isDemoClockRunning(clock)) return persistElapsed(clock, now);
  const stored = Number.isFinite(clock.elapsedSeconds) ? Math.max(0, Math.floor(clock.elapsedSeconds)) : 0;
  return { ...clock, startedAt: now - stored * 1000, paused: false };
}

export function mergeServerDemoStatus(
  clock: DemoClock,
  payload: DemoStatusPayload | null | undefined,
  now: number,
): { clock: DemoClock; subscribed: boolean } {
  if (!payload || typeof payload !== "object") {
    return { clock: persistElapsed(clock, now), subscribed: false };
  }
  const subscribed = payload.subscribed === true;
  let next = persistElapsed(clock, now);
  const remoteElapsed = Number(payload.elapsedSeconds);
  if (Number.isFinite(remoteElapsed) && remoteElapsed >= 0) {
    next = {
      ...next,
      started: next.started || payload.started === true || remoteElapsed > 0,
      elapsedSeconds: Math.min(DEMO_LIMIT_SECONDS, Math.max(next.elapsedSeconds, Math.floor(remoteElapsed))),
    };
    if (next.started && next.startedAt == null && next.paused !== true) {
      next = { ...next, startedAt: now - next.elapsedSeconds * 1000, paused: false };
    }
  } else if (payload.started === true && !next.started) {
    next = { ...next, started: true, startedAt: next.startedAt ?? now, paused: next.paused === true };
  }
  if (payload.expired === true) {
    next = { ...next, started: true, elapsedSeconds: DEMO_LIMIT_SECONDS };
  }
  return { clock: persistElapsed(next, now), subscribed };
}

export function formatDemoClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function demoBadgeLabel(clock: DemoClock, now: number, subscribed: boolean): string | null {
  if (subscribed) return null;
  if (!clock.started) return "10-minute free demo";
  if (isDemoExpired(clock, now, subscribed)) return "Free demo ended";
  return `Demo ${formatDemoClock(remainingSeconds(clock, now))}`;
}
