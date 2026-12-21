"use strict";
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const source = file => fs.readFileSync(path.resolve(root, file), "utf8");

// A fresh module graph simulates a relaunch. Only the supplied device storage persists.
function fixture(store = new Map(), now = Date.now()) {
  // An independent local calendar per reader, including overnight returns.
  class Clock extends Date {
    static now() { return now; }
  }
  const reviewDay = days => {
    const local = new Date(now);
    now = local.setDate(local.getDate() + days);
  };
  const storage = {
    async getItem(key) { return store.get(key) ?? null; },
    async setItem(key, value) {
      store.set(key, value);
      if (String(key).includes("/paper/v1/")) now += 1;
    },
    async multiGet(keys) { return keys.map(key => [key, store.get(key) ?? null]); },
    async multiRemove(keys) { for (const key of keys) store.delete(key); },
  };
  const cache = new Map();
  function load(file) {
    const filename = path.resolve(root, file.endsWith(".ts") ? file : file + ".ts");
    if (cache.has(filename)) return cache.get(filename);
    const exports = {};
    cache.set(filename, exports);
    const { outputText } = ts.transpileModule(source(filename), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    function resolve(name) {
      if (name === "@react-native-async-storage/async-storage") return { default: storage };
      if (!name.startsWith(".")) throw Error("Unexpected dependency: " + name);
      return load(path.resolve(path.dirname(filename), name));
    }
    new Function("exports", "require", "Date", outputText)(exports, resolve, Clock);
    return exports;
  }
  const state = load("app/utils/argState.ts");
  const archive = load("app/_lib/hiddenArchive.ts");
  const artifacts = load("app/_lib/archiveArtifacts.ts");
  const { resolveArchiveReply: reply } = load("app/_lib/archiveConversation.ts");
  const { recoveredNotes } = load("app/_lib/journalModel.ts");
  async function notes(owner = null) {
    return recoveredNotes(await state.getArgDiscoveryState(owner), await state.getArchiveFlags(owner));
  }
  return { reviewDay, now: Clock.now, load, store, storage, state, archive, artifacts, notes, reply };
}

module.exports = { fixture, source };
