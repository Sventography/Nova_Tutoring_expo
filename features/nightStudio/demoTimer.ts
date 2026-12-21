/** 10-minute Night Studio free demo clock. Starts only after a topic and a lesson. */

export const DEMO_LIMIT_SECONDS = 600;

export type DemoClock = {
  started: boolean;
  startedAt: number | null;
  elapsedSeconds: number;
  topicId: string | null;
  lessonId: string | null;
};

export type DemoStatusPayload = {
  elapsedSeconds?: number;
  remainingSeconds?: number;
  started?: boolean;
  expired?: boolean;
  subscribed?: boolean;
};

export function emptyDemoClock(): DemoClock {
  return {
    started: false,
    startedAt: null,
    elapsedSeconds: 0,
    topicId: null,
    lessonId: null,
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
  };
}

export function elapsedSeconds(clock: DemoClock, now: number): number {
  const stored = Number.isFinite(clock.elapsedSeconds) ? Math.max(0, Math.floor(clock.elapsedSeconds)) : 0;
  if (!clock.started || clock.startedAt == null || !Number.isFinite(now)) {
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
    if (next.started && next.startedAt == null) {
      next = { ...next, startedAt: now - next.elapsedSeconds * 1000 };
    }
  } else if (payload.started === true && !next.started) {
    next = { ...next, started: true, startedAt: next.startedAt ?? now };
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
