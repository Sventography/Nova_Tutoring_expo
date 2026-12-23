"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "app/_lib/voiceTurn.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function("exports", "module", js)(mod.exports, mod);
const { planVoiceTurn, VOICE_RETRY_MESSAGE } = mod.exports;

const heard = planVoiceTurn({
  ok: false,
  transcript: "  What is an ideal? ",
  answer: "",
});
assert.equal(heard.transcript, "What is an ideal?");
assert.equal(heard.retry, false);

const answered = planVoiceTurn({
  ok: true,
  transcript: "What is an ideal?",
  answer: "An ideal absorbs multiplication.",
});
assert.equal(answered.retry, false);
assert.equal(answered.transcript, "What is an ideal?");

const missed = planVoiceTurn({ ok: false, transcript: "   ", answer: null });
assert.equal(missed.transcript, "");
assert.equal(missed.retry, true);
assert.match(VOICE_RETRY_MESSAGE, /still here/);
assert.equal(/temporarily unavailable/i.test(VOICE_RETRY_MESSAGE), false);

const ask = fs.readFileSync(path.join(__dirname, "..", "app/(tabs)/ask.tsx"), "utf8");
const voiceSend = ask.slice(ask.indexOf("const sendVoiceClip"), ask.indexOf("const submitRecording ="));
assert.ok(voiceSend.includes("callTranscribeApi"));
assert.ok(voiceSend.indexOf("callTranscribeApi") < voiceSend.indexOf('role: "user"'));
assert.ok(voiceSend.indexOf('role: "user"') < voiceSend.indexOf("callAskApi("));
assert.equal(voiceSend.includes("callAskApi(\"\""), false);
assert.ok(voiceSend.includes("VOICE_RETRY_MESSAGE"));
assert.equal(/temporarily unavailable/i.test(voiceSend), false);
assert.ok(ask.includes("Read answers aloud, on"));
assert.equal(ask.includes("Answers stay as text"), false);
assert.ok(ask.includes("speakAnswer(latest.text"));
assert.ok(ask.includes("VOICE_RECORDING_STATUS"));
assert.ok(ask.includes("VOICE_TRANSCRIBING_STATUS"));
assert.ok(ask.includes('accessibilityLabel="Retry recording"'));

console.log("PASS: voice transcript shows as the user bubble, and a failed transcription keeps the clip.");

const { voiceFailure } = mod.exports;
assert.equal(voiceFailure(503, null).retry, true);
assert.equal(voiceFailure(0, null).retry, true);
for (const status of [400, 401, 403, 404, 413, 415]) assert.equal(voiceFailure(status, null).retry, false);
assert.match(ask, /Edit transcribed question/);
assert.match(voiceSend, /if \(!transcribed.ok \|\| plan.retry/);
assert.equal(voiceSend.match(/await callAskApi\(/g).length, 1);
