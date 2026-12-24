"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const { EventEmitter } = require("node:events");
const { test } = require("node:test");
const { withLegacyMetroChangeEvent, installLegacyMetroWatcherEvents } = require("../compat/metro-watcher-events.cjs");
const expoRoot = path.dirname(require.resolve("@expo/cli/package.json"));
const { observeAnyFileChanges, observeFileChanges } = require(path.join(expoRoot, "build/src/start/server/metro/waitForMetroToObserveTypeScriptFile.js"));

function fixture() {
  const watcher = new EventEmitter();
  const metro = { getBundler: () => ({ getBundler: () => ({ getWatcher: () => watcher }) }) };
  const server = new EventEmitter();
  const rootDir = path.resolve("/tmp/nova-metro-fixture");
  const changes = {
    addedFiles: new Map([["app/new.tsx", { isSymlink: false, modifiedTime: 1 }]]),
    modifiedFiles: new Map([["app/changed.ts", { isSymlink: true, modifiedTime: 2 }]]),
    removedFiles: new Map([["app/removed.ts", { isSymlink: false, modifiedTime: null }]]),
    addedDirectories: new Set(["app/added"]), removedDirectories: new Set(["app/removed"]),
  };
  return { watcher, metro, server, event: Object.freeze({ rootDir, changes, logger: { fixture: true } }) };
}

test("the installed Expo observer receives a compatible queue without changing Metro's payload", () => {
  const { watcher, metro, server, event } = fixture();
  const observed = [];
  observeAnyFileChanges({ metro, server }, events => { for (const item of events) observed.push(item); });
  assert.throws(() => watcher.emit("change", event), /iterable/, "reproduces the SDK/Metro contract mismatch");
  assert.equal(installLegacyMetroWatcherEvents(metro), true);
  const installedEmit = watcher.emit;
  assert.equal(installLegacyMetroWatcherEvents(metro), true);
  assert.equal(watcher.emit, installedEmit, "installation is idempotent");
  let delivered;
  watcher.on("change", next => { delivered = next; });
  assert.equal(watcher.emit("change", event), true);
  assert.equal(observed.length, 5);
  assert.equal(delivered.changes, event.changes);
  assert.equal(delivered.logger, event.logger);
  assert.equal(delivered.rootDir, event.rootDir);
  assert.equal(event.eventsQueue, undefined, "read-only source payload is not mutated");
  assert.deepEqual(observed.map(item => [item.type, item.metadata.type]), [["add", "f"], ["change", "l"], ["delete", "f"], ["add", "d"], ["delete", "d"]]);
  assert.equal(observed[0].filePath, path.join(event.rootDir, "app/new.tsx"));
  server.emit("close");
});

test("Expo file-specific observation and other emitter events retain their behavior", () => {
  const { watcher, metro, server, event } = fixture();
  installLegacyMetroWatcherEvents(metro);
  let calls = 0;
  observeFileChanges({ metro, server }, [path.join(event.rootDir, "app/new.tsx")], () => { calls += 1; });
  watcher.emit("change", event);
  assert.equal(calls, 1);
  let status;
  watcher.on("status", (...args) => { status = args; });
  const body = { type: "health_check" };
  watcher.emit("status", body, 42);
  assert.deepEqual(status, [body, 42]);
  server.emit("close");
  watcher.emit("change", event);
  assert.equal(calls, 1, "the original Expo close cleanup still removes its listener");
});

test("Metro's actual aggregated iterator and metadata shape remain reusable", () => {
  const metroRequire = createRequire(require.resolve("metro"));
  const fileMapRoot = path.dirname(metroRequire.resolve("metro-file-map/package.json"));
  const { FileSystemChangeAggregator } = require(path.join(fileMapRoot, "src/lib/FileSystemChangeAggregator.js"));
  const C = require(path.join(fileMapRoot, "src/constants.js")).default;
  const aggregator = new FileSystemChangeAggregator();
  const raw = [];
  raw[C.MTIME] = 123;
  raw[C.SYMLINK] = 0;
  aggregator.fileAdded("app/created.tsx", raw);
  aggregator.fileModified("app/modified.ts", raw, raw);
  aggregator.fileRemoved("app/removed.ts", raw);
  aggregator.directoryAdded("app/new-dir");
  const changes = aggregator.getMappedView(metadata => ({ isSymlink: metadata[C.SYMLINK] !== 0, modifiedTime: metadata[C.MTIME] ?? null }));
  const event = { rootDir: "/project", changes, logger: null };
  const adapted = withLegacyMetroChangeEvent(event);
  assert.equal(adapted.eventsQueue.length, 4);
  assert.deepEqual(adapted.eventsQueue[0].metadata, { type: "f", modifiedTime: 123, size: null });
  assert.equal(Array.from(changes.addedFiles).length, 1, "Metro can still iterate its native changes after Expo receives the queue");
  assert.equal(withLegacyMetroChangeEvent(event).eventsQueue.length, 4);
});

test("legacy events, unknown payloads and server adapters without watchers are safe", () => {
  const legacy = { eventsQueue: [{ type: "change", filePath: "a.ts" }], changes: {} };
  assert.equal(withLegacyMetroChangeEvent(legacy), legacy);
  for (const event of [null, undefined, {}, { changes: [] }]) assert.equal(withLegacyMetroChangeEvent(event), event);
  assert.equal(installLegacyMetroWatcherEvents(null), false);
  assert.equal(installLegacyMetroWatcherEvents({}), false);
  assert.equal(installLegacyMetroWatcherEvents({ getBundler: () => { throw new Error("not watching"); } }), false);
});

test("Metro configuration preserves an existing middleware enhancer", () => {
  const calls = [];
  const defaults = {
    cacheVersion: "fixture", resolver: { assetExts: [] },
    server: { enhanceMiddleware: (middleware, server) => { calls.push([middleware, server]); return "existing-enhancer"; } },
  };
  const installs = [];
  const context = {
    __dirname: path.join(__dirname, ".."), module: { exports: {} }, process: { env: {} },
    require: name => name === "expo/metro-config" ? { getDefaultConfig: () => defaults }
      : name === "./compat/metro-watcher-events.cjs" ? { installLegacyMetroWatcherEvents: server => installs.push(server) }
      : require(name),
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../metro.config.js"), "utf8"), context);
  const server = {};
  assert.equal(context.module.exports.server.enhanceMiddleware("middleware", server), "existing-enhancer");
  assert.deepEqual(calls, [["middleware", server]]);
  assert.deepEqual(installs, [server]);
});
