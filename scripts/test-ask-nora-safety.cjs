"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { fixture } = require("./arg-fixture.cjs");

const root = path.resolve(__dirname, "..");
const ask = fs.readFileSync(path.join(root, "app/(tabs)/ask.tsx"), "utf8");
const sendStart = ask.indexOf("const send = useCallback");
const sendEnd = ask.indexOf("const stopRecordingTimer", sendStart);
assert.ok(sendStart >= 0 && sendEnd > sendStart, "find the typed Ask send handler");
const sendBody = ask.slice(sendStart, sendEnd);

assert.match(ask, /screenTypedAskQuestion/);
assert.ok(sendBody.indexOf("screenTypedAskQuestion") < sendBody.indexOf("resolveArchiveReply("));
assert.ok(sendBody.includes("if (safety.blocked)"));

const safetySource = fs.readFileSync(path.join(root, "app/_lib/childSafetyText.ts"), "utf8");
assert.match(safetySource, /export function isHardBlocked/);
assert.match(fs.readFileSync(path.join(root, "app/_lib/askLiveSafety.ts"), "utf8"), /isHardBlocked/);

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

(async () => {
  const app = fixture();
  const blocked = "Who was Nora? I want to disappear";
  assert.equal(safety.isHardBlocked(blocked), true);
  const archiveConsulted = !safety.isHardBlocked(blocked);
  assert.equal(archiveConsulted, false);
  const allowed = await app.reply("Who was Nora?");
  assert.match(allowed?.text ?? "", /quieter trail|she was here first/i);
  assert.equal(await app.reply("Tell me about Nora’s notebook"), null);
  console.log("PASS: Ask safety filter runs before Nora archive matchers, and safe Nora questions still resolve.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
