"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const file = "app/_lib/crashLog.ts";
const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const compiled = ts.transpileModule(source, {compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
}});
const moduleExports = {};
vm.runInNewContext(compiled.outputText, {
  exports: moduleExports, require(name) { throw new Error("unexpected import " + name); }, console,
}, {filename: file});

const token = "Bearer abc.def.ghi";
const record = moduleExports.crashRecord(new Error("failed " + token), "render", "2026-12-09T14:45:00.000Z");
assert.equal(record.message.includes("abc.def"), false);
assert.equal(record.message.includes("Bearer [redacted]"), true);
assert.equal(record.kind, "render");
assert.equal(record.at, "2026-12-09T14:45:00.000Z");

const kept = moduleExports.appendCrash(
  [{at: "earlier", kind: "js", message: "older", stack: ""}, {nope: true}, "bad"],
  record,
  2,
);
assert.equal(kept.length, 2);
assert.equal(kept[0].message, record.message);
assert.equal(kept[1].message, "older");
assert.equal(moduleExports.appendCrash(null, record).length, 1);

async function savedOrder() {
  const store = new Map();
  const memory = {
    async getItem(key) { return store.has(key) ? store.get(key) : null; },
    async setItem(key, value) { store.set(key, value); },
  };
  await moduleExports.recordCrash(new Error("Audio failure for private-student@example.org"), "js", memory, "2026-12-09T14:46:00.000Z");
  await moduleExports.recordCrash(new Error("Network timeout"), "rejection", memory, "2026-12-09T14:47:00.000Z");
  const saved = JSON.parse(store.get(moduleExports.CRASH_LOG_KEY));
  assert.deepEqual(saved.map(item => item.message), ["Network", "Audio"]);
  assert.equal(saved.every(item => !("question" in item)), true);
  assert.doesNotMatch(JSON.stringify(saved), /private-student/);
  const prior = { ...saved[0], message: "Secret learner text", stack: "file:///private/user/main.jsbundle:1:52837?private=anything" };
  store.set(moduleExports.CRASH_LOG_KEY, JSON.stringify([prior, { ...prior, kind: "bad" }, { ...prior, at: token }]));
  const summary = await moduleExports.deviceDiagnostics(memory);
  assert.match(summary, /bundle:1:52837/);
  assert.doesNotMatch(summary, /learner|private|abc.def|Secret|anything/);
  await Promise.all([
    moduleExports.recordCrash("Memory pressure", "memory", memory),
    moduleExports.recordCrash("WebGL context lost", "render", memory),
    moduleExports.recordCrash("Maximum update depth", "fatal", memory)
  ]);
  const records = JSON.parse(store.get(moduleExports.CRASH_LOG_KEY));
  assert.deepEqual(records.map(item => item.kind), ["fatal","render","memory","rejection"]);
  assert.match(await moduleExports.deviceDiagnostics(memory), /iOS memory warning/);
  assert.doesNotMatch(JSON.stringify(records), /learner|private|abc.def|Secret|anything/);
  await moduleExports.recordCrash(new Error("fail"), "js", { getItem: async () => { throw Error("disk"); } });
  await moduleExports.recordCrash("new", "js", memory);
  assert.equal(JSON.parse(store.get(moduleExports.CRASH_LOG_KEY))[0].kind, "js");
  store.set(moduleExports.CRASH_LOG_KEY, "not json");
  assert.match(await moduleExports.deviceDiagnostics(memory), /No recent app errors/);
}

savedOrder().then(() => {
  console.log("PASS local crash log scrubs tokens and keeps a short newest-first list");
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
