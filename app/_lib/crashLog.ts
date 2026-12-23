export type CrashKind = "fatal" | "js" | "render" | "rejection" | "memory";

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

const incidentNames = {
  js: "JavaScript", fatal: "Fatal JavaScript", rejection: "Promise rejection",
  render: "Screen render", memory: "iOS memory warning",
};

// Never put a learner's error message or raw stack on a shared screen.
// Older builds used this same storage key, so filter on read as well as write.
function category(message: string): string {
  if (/maximum update depth|too many re-renders|render loop/i.test(message)) return "Render loop";
  if (/webgl|glview|context lost|graphics/i.test(message)) return "Graphics";
  if (/out of memory|allocation failed|memory pressure/i.test(message)) return "Memory pressure";
  if (/call stack|recursion/i.test(message)) return "Recursion";
  if (/microphone|recording|audio/i.test(message)) return "Audio";
  if (/timeout|timed out|network/i.test(message)) return "Network";
  if (/cannot read|is not a function|type error/i.test(message)) return "Type error";
  return "Unclassified";
}

function safeRecord(record: CrashRecord): CrashRecord | null {
  if (!isRecord(record) || !Object.prototype.hasOwnProperty.call(incidentNames, record.kind) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(record.at) ||
      !Number.isFinite(Date.parse(record.at))) return null;
  // Keep only bundle line/column pairs. A URL, query string, file path,
  // function name or device identifier cannot pass through this format.
  const positions = record.stack.slice(0, 1200).match(/(?:main\.jsbundle|index\.bundle|bundle):\d{1,8}:\d{1,9}\b/g);
  const stack = (positions ?? []).slice(0, 3).map(p => p.replace(/^[^:]+/, "bundle")).join(" ");
  return { kind: record.kind, at: record.at, message: category(record.message.slice(0, 300)), stack };
}

function parseLog(raw: string | null): CrashRecord[] {
  try {
    const rows = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(rows)) return [];
    return rows.slice(0, MAX_RECORDS).map(safeRecord).filter((r): r is CrashRecord => !!r);
  } catch { return []; }
}

export async function deviceDiagnostics(store: Store) {
  try {
    const records = parseLog(await store.getItem(CRASH_LOG_KEY));
    if (!records.length) return "No recent app errors or memory warnings were recorded on this device. A sudden iOS shutdown may leave no app record.";
    return records.slice(0, 4).map(r =>
      r.at.slice(0, 16).replace("T", " ") + " UTC · " + incidentNames[r.kind] +
      (r.kind === "memory" ? "" : " · " + r.message) + (r.stack ? "\n" + r.stack : "")
    ).join("\n\n") + "\n\nA memory warning alone does not mean the app crashed. Nothing was sent.";
  } catch { return "Device diagnostics could not be read."; }
}

let writes = Promise.resolve();
let pending = 0;
let installed = false;

export async function recordCrash(error: unknown, kind: CrashKind, store: Store, at = new Date().toISOString()) {
  if (pending >= MAX_RECORDS) return;
  try {
    const record = safeRecord(crashRecord(error, kind, at));
    if (!record) return;
    pending++;
    // Preserve exceptions that arrive while an earlier warning is being saved.
    writes = writes.then(async () => {
      const prior = parseLog(await store.getItem(CRASH_LOG_KEY));
      await store.setItem(CRASH_LOG_KEY, JSON.stringify(appendCrash(prior, record)));
    }).catch(() => {}).finally(() => { pending--; });
    await writes;
  } catch { /* Reporting must never turn into a second error. */ }
}

export function installCrashReporting(store?: Store) {
  if (installed) return;
  installed = true;
  const storage: Store = store ?? require("@react-native-async-storage/async-storage").default;
  try {
    const { AppState, Platform } = require("react-native");
    if (Platform.OS === "ios") {
      let lastWarning = -Infinity;
      AppState.addEventListener("memoryWarning", () => {
        const now = Date.now();
        if (now - lastWarning < 60_000) return;
        lastWarning = now;
        void recordCrash("Memory pressure", "memory", storage);
      });
    }
  } catch { /* No native hooks in the test runner. */ }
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
