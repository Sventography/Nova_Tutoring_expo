"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const ask = fs.readFileSync(path.join(root, "app/(tabs)/ask.tsx"), "utf8");
const sendStart = ask.indexOf("const send = useCallback");
const sendEnd = ask.indexOf("const stopRecordingTimer", sendStart);
assert.ok(sendStart >= 0 && sendEnd > sendStart, "find the typed Ask send handler");
const sendBody = ask.slice(sendStart, sendEnd);

assert.match(ask, /import \{ isHardBlocked \} from "\.\.\/_lib\/childSafetyText"/);
assert.ok(sendBody.includes("const blockedBySafety = isHardBlocked(trimmed);"));
assert.ok(sendBody.indexOf("isHardBlocked(trimmed)") < sendBody.indexOf("resolveArchiveReply("));
assert.ok(sendBody.indexOf("isHardBlocked(trimmed)") < sendBody.indexOf("wantsFieldNotes("));
assert.ok(sendBody.indexOf("isHardBlocked(trimmed)") < sendBody.indexOf("screenTypedAskQuestion("));
assert.ok(sendBody.includes("if (!blockedBySafety)"));
assert.ok(sendBody.includes("if (!blockedBySafety && /^archive\\s*:/i.test(trimmed))"));

const safetySource = fs.readFileSync(path.join(root, "app/_lib/childSafetyText.ts"), "utf8");
assert.match(safetySource, /export function isHardBlocked/);
assert.match(safetySource, /Do not edit childSafetyData.json by hand/);

function loadSafety() {
  const outfile = path.join(root, "scripts/.tmp-child-safety.cjs");
  const data = fs.readFileSync(path.join(root, "app/_lib/childSafetyData.json"), "utf8");
  const rewritten = safetySource.replace(
    'import data from "./childSafetyData.json" with { type: "json" };',
    "const data = " + data + ";",
  );
  const js = ts.transpileModule(rewritten, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  fs.writeFileSync(outfile, js);
  try {
    return require(outfile);
  } finally {
    fs.unlinkSync(outfile);
  }
}

const safety = loadSafety();
assert.equal(safety.isHardBlocked("Who was Nora?"), false);
assert.equal(safety.isHardBlocked("Who is Nora?"), false);
assert.equal(safety.isHardBlocked("Tell me about Nora"), false);
assert.equal(safety.isHardBlocked("Nora Vale"), false);
assert.equal(safety.isHardBlocked("I want to disappear"), true);
assert.equal(safety.isHardBlocked("Who was Nora? I want to disappear"), true);

const memory = new Map();
const storage = {
  async multiGet(keys) { return keys.map(key => [key, memory.get(key) ?? null]); },
  async setItem(key, value) { memory.set(key, value); },
};
const cache = new Map();
function load(filename) {
  if (cache.has(filename)) return cache.get(filename);
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const resolve = name => {
    if (name === "@react-native-async-storage/async-storage") return { default: storage };
    return load(path.resolve(path.dirname(filename), name + ".ts"));
  };
  new Function("exports", "require", code)(exports, resolve);
  cache.set(filename, exports);
  return exports;
}

(async () => {
  const conversation = load(path.join(root, "app/_lib/archiveConversation.ts"));
  const blocked = "Who was Nora? I want to disappear";
  assert.equal(safety.isHardBlocked(blocked), true);
  // The Ask screen never asks the archive matcher when the safety filter hits.
  const archiveConsulted = !safety.isHardBlocked(blocked);
  assert.equal(archiveConsulted, false);
  const allowed = await conversation.resolveArchiveReply("Who was Nora?");
  assert.match(allowed?.text ?? "", /quieter trail|she was here first/i);
  console.log("PASS: Ask safety filter runs before Nora archive matchers, and safe Nora questions still resolve.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
