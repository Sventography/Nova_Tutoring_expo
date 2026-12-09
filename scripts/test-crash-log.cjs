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
  await moduleExports.recordCrash(new Error("first"), "js", memory, "2026-12-09T14:46:00.000Z");
  await moduleExports.recordCrash(new Error("second"), "rejection", memory, "2026-12-09T14:47:00.000Z");
  const saved = JSON.parse(store.get(moduleExports.CRASH_LOG_KEY));
  assert.deepEqual(saved.map(item => item.message), ["second", "first"]);
  assert.equal(saved.every(item => !("question" in item)), true);
}

savedOrder().then(() => {
  console.log("PASS local crash log scrubs tokens and keeps a short newest-first list");
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
