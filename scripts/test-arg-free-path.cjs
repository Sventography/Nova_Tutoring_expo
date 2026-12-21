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
assert.ok(sendBody.includes("localReply = await resolveLocalArgReply(trimmed, visibleMessages, archiveOwner);"));
assert.ok(sendBody.indexOf("if (localReply)") < sendBody.indexOf("if (aiLimitReached)"));
assert.ok(sendBody.indexOf("if (aiLimitReached)") < sendBody.indexOf("const apiRes = await callAskApi("));
const local = sendBody.slice(sendBody.indexOf("if (archive)"), sendBody.indexOf("if (aiLimitReached)"));
assert.ok(local.includes("novaIntrusion: true"));
assert.equal(local.includes("addIslandXp"), false, "ARG clues may not farm Island XP");
assert.equal(local.includes("onAskQuestion"), false, "ARG clues may not farm Ask achievements");

assert.ok(source.includes("async function resolveLocalArgReply("));
assert.ok(source.includes("recentArgText.includes(\"white rabbit\") || discovery.whiteRabbitClueUnlocked"));
assert.equal(source.includes("q.includes(\"n.v.\")"), false, "asking who N.V. is must not return the initials again");
// Only the local story lookup is simulated. Evaluate the screen's real
// button guard, then run the actual handler with the AI allowance exhausted.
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

async function submit(input, transcriptLoaded = true) {
  const state = {messages: [], input, blockedChecks: 0, calls: 0, error: null, rewardAttempts: 0};
  const ref = current => ({current});
  const noop = () => {};
  const reward = () => { state.rewardAttempts++; };
  const scope = {
    input, transcriptLoaded, aiLimitReached: true, eraseState: "idle",
    voiceStarting: ref(false), sendLock: ref(false), heldVoiceRef: ref(null), recordingRef: ref(null),
    inArchiveEnding: false, lastMessage: null, archiveOwner: "fixture", visibleMessages: [],
    ARG_ACT1_FINALE_REPLY: "finale", resolveArchiveReply: async () => null,
    isHardBlocked: () => false,
    isLegacyArchiveQuestion: text => text === clue,
    resolveLocalArgReply: async () => "A clue in the Shop.",
    deleteRecordingFile: noop, setVoiceRetryReady: noop, setUnansweredVoice: noop, setLoading: noop,
    setError: text => { state.error = text; }, setErrorCode: code => { state.code = code; },
    stopSpeaking: noop, setSpeaking: noop, setInput: text => { state.input = text; },
    setMessages: update => { state.messages = update(state.messages); },
    blockLiveTutoring: async () => { state.blockedChecks++; return false; },
    addIslandXp: reward, onAskQuestion: reward, syncArchiveReward: reward,
    callAskApi: async () => { state.calls++; }, presentMeteredAsk: reward,
    isOnline: () => true, accountToken: "fixture", activePersonality: "encouraging",
    accountId: "fixture", currentAccount: ref("fixture"),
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
  assert.equal(earned.blockedChecks, 0);
  assert.equal(earned.input, "");
  assert.deepEqual(earned.messages.map(m => [m.role, m.text, m.novaIntrusion]), [
    ["user", clue, true], ["assistant", "A clue in the Shop.", true],
  ]);
  const waiting = await submit(clue, false);
  assert.equal(waiting.messages.length, 0);
  assert.equal(waiting.input, clue);
  const regular = await submit("How does a light bulb work?");
  assert.equal(regular.code, "AI_MONTHLY_LIMIT_REACHED");
  assert.equal(regular.messages.length, 0);
  console.log("PASS: earned clues work with no AI credits, ordinary questions stay gated, and no rewards repeat.");
})().catch(error => { console.error(error); process.exitCode = 1; });
