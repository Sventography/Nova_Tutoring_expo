"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");

function load(file, extras = {}) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, name => extras[name] ?? require(name));
  return exports;
}

const child = {
  isHardBlocked: text => /\bshit\b/i.test(text),
  QUESTION_REDIRECT: "Let's focus on learning!",
  SELF_HARM_REPLY: "You matter.",
  UNCHECKED_FALLBACK: "Let's try that one again in a moment!",
};
const safety = load("app/_lib/askLiveSafety.ts", { "./childSafetyText": child });

(async () => {
  const local = await safety.screenTypedAskQuestion("this is shit", "https://example.test", "token", true);
  assert.equal(local.blocked, true);
  assert.equal(local.answer, child.QUESTION_REDIRECT);

  const original = global.fetch;
  global.fetch = async (url, options) => {
    assert.equal(url, "https://example.test/api/ask/safety");
    assert.equal(JSON.parse(options.body).question, "Whose finger?");
    return { ok: true, status: 200, json: async () => ({ ok: true, blocked: true, answer: "Let's focus on learning!" }) };
  };
  const live = await safety.screenTypedAskQuestion("Whose finger?", "https://example.test", "token", true);
  assert.equal(live.blocked, true);

  global.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  const missing = await safety.screenTypedAskQuestion("Whose finger?", "https://example.test", "token", true);
  assert.equal(missing.blocked, false);

  global.fetch = original;
  const offline = await safety.screenTypedAskQuestion("Whose finger?", "https://example.test", null, false);
  assert.equal(offline.blocked, false);
  console.log("PASS: typed Ask safety screens locally and through the live filter before clue matching.");
})().catch(error => { console.error(error); process.exitCode = 1; });
