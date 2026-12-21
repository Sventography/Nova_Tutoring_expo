"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "..", "app/(tabs)/ask.tsx"), "utf8");
const ts = require("typescript");
const file = ts.createSourceFile("ask.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let button, send;
function visit(node) {
  if (ts.isJsxOpeningElement(node) && node.tagName.getText(file) === "Pressable") {
    const props = Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute)
      .map(attr => [attr.name.getText(file), attr.initializer]));
    if (props.accessibilityLabel?.text === "Send message") button = props;
  }
  if (ts.isVariableDeclaration(node) && node.name.getText(file) === "send" &&
      ts.isCallExpression(node.initializer) && node.initializer.expression.getText(file) === "useCallback") {
    send = node.initializer.arguments[0];
  }
  ts.forEachChild(node, visit);
}
visit(file);
assert.equal(button?.onPress?.expression?.getText(file), "send");
assert.ok(button.disabled?.expression && send, "find the actual Send control and its handler");
const sendBody = send.getText(file);
assert.ok(sendBody.includes("const blockedBySafety = isHardBlocked(trimmed);"));
assert.ok(sendBody.indexOf("isHardBlocked(trimmed)") < sendBody.indexOf("screenTypedAskQuestion"));
assert.ok(sendBody.includes("screenTypedAskQuestion(trimmed, BACKEND_BASE, accountToken, isOnline())"));
assert.ok(sendBody.indexOf("isHardBlocked(trimmed)") < sendBody.indexOf("resolveArchiveReply"));
assert.ok(sendBody.indexOf("screenTypedAskQuestion") < sendBody.indexOf("resolveArchiveReply"));
assert.ok(sendBody.indexOf("resolveArchiveReply") < sendBody.indexOf("if (aiLimitReached)"));
assert.ok(sendBody.indexOf("if (aiLimitReached)") < sendBody.indexOf("const apiRes = await callAskApi("));
const local = sendBody.slice(sendBody.indexOf("if (archive)"), sendBody.indexOf("if (aiLimitReached)"));
assert.ok(local.includes("novaIntrusion: true"));
assert.equal(local.includes("addIslandXp"), false, "ARG clues may not farm Island XP");
assert.equal(local.includes("onAskQuestion"), false, "ARG clues may not farm Ask achievements");
assert.ok(source.includes("/archive-field-notes"), "Ask still opens Lantern Field Notes");

const disabled = new Function("loading", "transcriptLoaded", "input", "aiLimitReached",
  "return (" + button.disabled.expression.getText(file) + ");");
const clue = "Where is the white rabbit?";
for (const exhausted of [false, true]) {
  assert.equal(disabled(false, true, clue, exhausted), false);
  assert.equal(disabled(true, true, clue, exhausted), true);
  assert.equal(disabled(false, false, clue, exhausted), true);
  assert.equal(disabled(false, true, "   ", exhausted), true);
}
const code = ts.transpileModule("module.exports = " + sendBody, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
}).outputText;

async function submit(input, transcriptLoaded = true, safety = { blocked: false }) {
  const state = {messages: [], input, blockedChecks: 0, calls: 0, error: null, rewardAttempts: 0, safetyCalls: 0};
  const ref = current => ({current});
  const noop = () => {};
  const reward = () => { state.rewardAttempts++; };
  const scope = {
    input, transcriptLoaded, aiLimitReached: true, eraseState: "idle",
    voiceStarting: ref(false), sendLock: ref(false), heldVoiceRef: ref(null), recordingRef: ref(null),
    answering: false, lastMessage: null, archiveOwner: "fixture", visibleMessages: [],
    resolveArchiveReply: async () => input === clue ? { text: "A clue in the Shop." } : null,
    wantsFieldNotes: () => false, readPages: async () => new Set(), PAGES: { opening: { body: "" }, lights: { body: "" } },
    isHardBlocked: () => false,
    screenTypedAskQuestion: async () => { state.safetyCalls++; return safety; },
    BACKEND_BASE: "https://example.test",
    deleteRecordingFile: noop, setVoiceRetryReady: noop, setUnansweredVoice: noop, setLoading: noop,
    setError: text => { state.error = text; }, setErrorCode: code => { state.code = code; },
    stopSpeaking: noop, setSpeaking: noop, setInput: text => { state.input = text; },
    setMessages: update => { state.messages = update(state.messages); },
    blockLiveTutoring: async () => { state.blockedChecks++; return false; },
    addIslandXp: reward, onAskQuestion: reward, syncArchiveReward: reward,
    callAskApi: async () => { state.calls++; }, presentMeteredAsk: reward,
    isOnline: () => true, accountToken: "fixture", activePersonality: "encouraging",
    accountId: "fixture", currentAccount: ref("fixture"),
    recordTimer: ref(null), discardRecording: async () => {},
  };
  const mod = {exports: null};
  new Function("module", ...Object.keys(scope), code)(mod, ...Object.values(scope));
  await mod.exports();
  assert.equal(scope.sendLock.current, false);
  assert.equal(state.rewardAttempts, 0);
  assert.equal(state.calls, 0);
  return state;
}

(async () => {
  const earned = await submit(clue);
  assert.equal(earned.error, null);
  assert.equal(earned.safetyCalls, 1);
  assert.equal(earned.blockedChecks, 0);
  assert.equal(earned.input, "");
  assert.deepEqual(earned.messages.map(m => [m.role, m.text, m.novaIntrusion]), [
    ["user", clue, true], ["assistant", "A clue in the Shop.", true],
  ]);
  const blocked = await submit(clue, true, { blocked: true, answer: "Let's focus on learning!" });
  assert.equal(blocked.safetyCalls, 1);
  assert.deepEqual(blocked.messages.map(m => [m.role, m.text]), [
    ["user", clue], ["assistant", "Let's focus on learning!"],
  ]);
  const waiting = await submit(clue, false);
  assert.equal(waiting.messages.length, 0);
  assert.equal(waiting.input, clue);
  const regular = await submit("How does a light bulb work?");
  assert.equal(regular.code, "AI_MONTHLY_LIMIT_REACHED");
  assert.equal(regular.messages.length, 0);
  console.log("PASS: live safety runs before clues, earned clues work with no AI credits, ordinary questions stay gated, and no rewards repeat.");
})().catch(error => { console.error(error); process.exitCode = 1; });
