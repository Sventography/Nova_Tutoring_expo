"use strict";

const path = require("node:path");
const installed = new WeakSet();

const iterable = value => value != null && typeof value !== "string" && typeof value[Symbol.iterator] === "function";

// Expo SDK 54 observes the legacy eventsQueue. Security-patched Metro 0.83.8
// emits aggregated changes instead. Keep Metro's payload intact and supply
// the legacy view only when the newer contract is present.
function withLegacyMetroChangeEvent(event) {
  if (!event || typeof event !== "object" || Array.isArray(event.eventsQueue) ||
      !event.changes || typeof event.changes !== "object" || typeof event.rootDir !== "string") return event;
  const eventsQueue = [];
  for (const [field, type] of [["addedFiles", "add"], ["modifiedFiles", "change"], ["removedFiles", "delete"]]) {
    const entries = event.changes[field];
    if (!iterable(entries)) continue;
    for (const entry of entries) {
      if (!Array.isArray(entry) || typeof entry[0] !== "string") continue;
      const [filePath, metadata] = entry;
      eventsQueue.push({
        type,
        filePath: path.resolve(event.rootDir, filePath),
        metadata: {
          type: metadata?.isSymlink ? "l" : "f",
          modifiedTime: metadata?.modifiedTime ?? null,
          size: null,
        },
      });
    }
  }
  for (const [field, type] of [["addedDirectories", "add"], ["removedDirectories", "delete"]]) {
    const entries = event.changes[field];
    if (!iterable(entries)) continue;
    for (const filePath of entries) {
      if (typeof filePath !== "string") continue;
      eventsQueue.push({ type, filePath: path.resolve(event.rootDir, filePath), metadata: { type: "d", modifiedTime: null, size: null } });
    }
  }
  return { ...event, eventsQueue };
}

function installLegacyMetroWatcherEvents(server) {
  let watcher;
  try {
    watcher = server?.getBundler?.()?.getBundler?.()?.getWatcher?.();
  } catch {
    // Static exporters and alternate Metro server adapters need no watcher.
    return false;
  }
  if (!watcher || typeof watcher.emit !== "function") return false;
  if (installed.has(watcher)) return true;
  const emit = watcher.emit;
  function emitCompatible(name, ...args) {
    if (name === "change" && args.length) args[0] = withLegacyMetroChangeEvent(args[0]);
    return emit.call(this, name, ...args);
  }
  try {
    watcher.emit = emitCompatible;
  } catch {
    return false;
  }
  if (watcher.emit !== emitCompatible) return false;
  installed.add(watcher);
  return true;
}

module.exports = { withLegacyMetroChangeEvent, installLegacyMetroWatcherEvents };
