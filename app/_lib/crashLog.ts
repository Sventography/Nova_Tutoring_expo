export type CrashKind = "fatal" | "js" | "render" | "rejection";

export type CrashRecord = {
  at: string;
  kind: CrashKind;
  message: string;
  stack: string;
};

type Store = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export const CRASH_LOG_KEY = "@nova/crash-log.v1";
const MAX_RECORDS = 8;

export function scrubCrashText(value: string, limit: number) {
  return value
    .replace(/bearer\s+[a-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

export function crashRecord(error: unknown, kind: CrashKind, at: string): CrashRecord {
  const errorLike = error && typeof error === "object" && "message" in error
    ? error as { message?: unknown; stack?: unknown }
    : null;
  const message = typeof error === "string" ? error
    : typeof errorLike?.message === "string" ? errorLike.message
    : "Unknown error";
  const stack = typeof errorLike?.stack === "string" ? errorLike.stack : "";
  return {
    at,
    kind,
    message: scrubCrashText(message || "Unknown error", 300),
    stack: scrubCrashText(stack, 1200),
  };
}

function isRecord(value: unknown): value is CrashRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as CrashRecord;
  return typeof record.at === "string" && typeof record.kind === "string"
    && typeof record.message === "string" && typeof record.stack === "string";
}

export function appendCrash(prior: unknown, record: CrashRecord, max = MAX_RECORDS): CrashRecord[] {
  const list = Array.isArray(prior) ? prior.filter(isRecord) : [];
  return [record, ...list].slice(0, max);
}

let writing = false;
let installed = false;

export async function recordCrash(error: unknown, kind: CrashKind, store: Store, at = new Date().toISOString()) {
  if (writing) return;
  writing = true;
  try {
    const raw = await store.getItem(CRASH_LOG_KEY);
    let prior: unknown = [];
    try { prior = raw ? JSON.parse(raw) : []; } catch { prior = []; }
    await store.setItem(CRASH_LOG_KEY, JSON.stringify(appendCrash(prior, crashRecord(error, kind, at))));
  } catch {
    // The recorder must not become a second crash.
  } finally {
    writing = false;
  }
}

export function installCrashReporting(store?: Store) {
  if (installed) return;
  installed = true;
  const storage: Store = store ?? require("@react-native-async-storage/async-storage").default;
  const utils = (globalThis as { ErrorUtils?: { getGlobalHandler?: () => (error: unknown, fatal?: boolean) => void; setGlobalHandler?: (handler: (error: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
  if (utils?.getGlobalHandler && utils?.setGlobalHandler) {
    const previous = utils.getGlobalHandler();
    utils.setGlobalHandler((error, fatal) => {
      void recordCrash(error, fatal ? "fatal" : "js", storage);
      if (typeof previous === "function") previous(error, fatal);
    });
  }
  try {
    const tracking = require("promise/setimmediate/rejection-tracking");
    tracking.enable({
      allRejections: true,
      onUnhandled: (_id: number, error: unknown) => { void recordCrash(error, "rejection", storage); },
      onHandled: () => {},
    });
  } catch {
    // Web and the Node test runner do not ship React Native's rejection polyfill.
  }
  const target = globalThis as { addEventListener?: (type: string, listener: (event: { reason?: unknown }) => void) => void };
  if (typeof target.addEventListener === "function") {
    target.addEventListener("unhandledrejection", (event) => {
      void recordCrash(event?.reason, "rejection", storage);
    });
  }
}
