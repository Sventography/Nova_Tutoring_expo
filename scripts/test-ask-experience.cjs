"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "app/_lib/askExperience.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function("exports", "module", js)(mod.exports, mod);
const { reconcileExperienceThread, bubblePersonality } = mod.exports;

const greetings = {
  encouraging: "Hey! I’m Encouraging Nova.",
  calm_focus: "Calm Focus Nova is ready. We’ll take one concept at a time, with no clutter and no rush.",
  playful: "Playful Nova reporting for duty! Let’s turn your question into something weird enough to remember.",
};

const calmIntro = {
  id: "sys1",
  role: "assistant",
  text: greetings.calm_focus,
  personality: "calm_focus",
};
const user = { id: "u1", role: "user", text: "What is an ideal?" };
const calmAnswer = {
  id: "a1",
  role: "assistant",
  text: "An ideal absorbs multiplication by the ring.",
  personality: "calm_focus",
};

const hydrated = reconcileExperienceThread(
  [calmIntro, { id: "mode-1", role: "system", text: "Playful Nova activated — Playful mode is active.", personality: "playful" }],
  "playful",
  null,
  greetings
);
assert.equal(hydrated.messages.length, 1);
assert.equal(hydrated.messages[0].personality, "playful");
assert.equal(hydrated.messages[0].text, greetings.playful);
assert.equal(hydrated.previousPersonality, "playful");

const switched = reconcileExperienceThread([calmIntro], "playful", "calm_focus", greetings);
assert.equal(switched.messages.length, 1);
assert.equal(switched.messages[0].text, greetings.playful);
assert.equal(switched.messages[0].personality, "playful");
assert.ok(!switched.messages.some((message) => message.text.includes("activated")));

const history = reconcileExperienceThread(
  [calmIntro, user, calmAnswer],
  "playful",
  "calm_focus",
  greetings
);
assert.equal(history.messages[0].personality, "calm_focus");
assert.equal(history.messages[0].text, greetings.calm_focus);
assert.equal(history.messages[2].personality, "calm_focus");
assert.equal(history.messages[2].text, calmAnswer.text);
assert.equal(history.messages[3].personality, "playful");
assert.equal(history.messages[3].text, greetings.playful);

const thread = [calmIntro, user, calmAnswer];
const opened = reconcileExperienceThread(thread, "playful", null, greetings);
assert.equal(opened.messages.length, 3);
assert.equal(opened.messages[2].personality, "calm_focus");
assert.equal(opened.messages, thread);

const same = reconcileExperienceThread(
  [{ id: "sys1", role: "assistant", text: greetings.playful, personality: "playful" }],
  "playful",
  "playful",
  greetings
);
assert.equal(same.messages.length, 1);
assert.equal(same.messages[0].id, "sys1");

assert.equal(bubblePersonality(undefined), "encouraging");
assert.equal(bubblePersonality("calm_focus"), "calm_focus");
assert.notEqual(bubblePersonality(undefined), "playful");

const ask = fs.readFileSync(path.join(__dirname, "..", "app/(tabs)/ask.tsx"), "utf8");
assert.ok(ask.includes("reconcileExperienceThread"));
assert.ok(ask.includes("bubblePersonality"));
assert.doesNotMatch(ask, /item\.personality \?\? activePersonality/);
assert.doesNotMatch(ask, /Nova activated/);

console.log("PASS: Ask intros follow the selected experience without relabeling older bubbles.");
