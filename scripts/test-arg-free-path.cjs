"use strict";
const assert = require("node:assert/strict");
const ts = require("typescript");
const { source, fixture } = require("./arg-fixture.cjs");
const screen = source("app/(tabs)/ask.tsx");
const send = screen.split("  const send = useCallback(")[1].split("  const renderItem =")[0];
let last = -1;
for (const token of ["if (await answerFromJournal(userMsg))",
  "if (await blockLiveTutoring())", "if (aiLimitReached)", "if (!isOnline())", "const apiRes = await callAskApi("]) {
  const i = send.indexOf(token);
  assert.ok(i > last, token);
  last = i;
}
const local = screen.split("const answerFromJournal = useCallback(")[1].split("const send = useCallback")[0];
assert.ok(local.includes("resolveArchiveReply(userMsg.text, archiveOwner, answering)"));
const voice = screen.split("const sendVoiceClip =")[1].split("const submitRecording")[0];
const route = voice.indexOf("await answerFromJournal(");
assert.ok(voice.indexOf("if (transcribed.safetyAnswer)") > 0 && voice.indexOf("if (transcribed.safetyAnswer)") < route);
assert.ok(route < voice.indexOf("await callAskApi("));
assert.match(local, /novaIntrusion: true/);
assert.doesNotMatch(local, /onAskQuestion|addIslandXp|callAskApi|presentMeteredAsk/);
assert.match(local, /if \(archive.finished && accountId && accountToken\)[\s\S]*completeArchive/);
assert.ok(screen.includes("disabled={loading || !transcriptLoaded || !input.trim()}"));
assert.ok(screen.includes('<ArchiveInk author="nova">{item.text}</ArchiveInk>'));
assert.ok(screen.includes('<PageText id="draft" />'));
assert.ok(source("app/_lib/askTranscript.ts").includes("message.novaIntrusion"));

// Exercise the screen's real Send control and callbacks with an exhausted AI
// allowance, using only device storage for the earned story response.
const file = ts.createSourceFile("ask.tsx", screen, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let button;
const callbacks = new Map();
function visit(node) {
  if (ts.isJsxOpeningElement(node) && node.tagName.getText(file) === "Pressable") {
    const props = Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute)
      .map(attr => [attr.name.getText(file), attr.initializer]));
    if (props.accessibilityLabel?.text === "Send message") button = props;
  }
  if (ts.isVariableDeclaration(node) && node.initializer && ts.isCallExpression(node.initializer) &&
      node.initializer.expression.getText(file) === "useCallback") {
    callbacks.set(node.name.getText(file), node.initializer.arguments[0].getText(file));
  }
  ts.forEachChild(node, visit);
}
visit(file);
assert.equal(button?.onPress?.expression?.getText(file), "send");
assert.ok(button.disabled?.expression && callbacks.has("send") && callbacks.has("answerFromJournal"));
const disabled = new Function("loading", "transcriptLoaded", "input", "aiLimitReached",
  "return (" + button.disabled.expression.getText(file) + ");");
for (const exhausted of [false, true]) {
  assert.equal(disabled(false, true, "What does the garden note mean?", exhausted), false);
  assert.equal(disabled(true, true, "A clue", exhausted), true);
  assert.equal(disabled(false, false, "A clue", exhausted), true);
  assert.equal(disabled(false, true, "   ", exhausted), true);
}
function callback(name, scope) {
  const code = ts.transpileModule("module.exports = " + callbacks.get(name), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
  }).outputText;
  const mod = {exports: null};
  new Function("module", ...Object.keys(scope), code)(mod, ...Object.values(scope));
  return mod.exports;
}
async function submit(input, {transcriptLoaded = true, diskFull = false} = {}) {
  const app = fixture();
  await app.archive.findPage("garden", null);
  if (diskFull) app.storage.setItem = async () => { throw Error("disk full"); };
  const state = {messages: [], input, blockedChecks: 0, calls: 0, error: null, rewardAttempts: 0, storyCalls: 0};
  const ref = current => ({current});
  const noop = () => {};
  const reward = () => { state.rewardAttempts++; };
  const scope = {
    input, transcriptLoaded, aiLimitReached: true, eraseState: "idle",
    voiceStarting: ref(false), sendLock: ref(false), heldVoiceRef: ref(null), recordingRef: ref(null),
    archiveOwner: null, answering: false, accountId: "fixture", accountToken: "fixture",
    currentAccount: ref("fixture"), archiveChallenge: ref(null), BACKEND_BASE: "fixture",
    resolveArchiveReply: async (...args) => { state.storyCalls++; return app.reply(...args); },
    completeArchive: reward, archiveReceiptText: reward, syncArchiveReward: reward,
    refreshCoins: reward, refreshArchiveOwnership: reward,
    deleteRecordingFile: noop, setVoiceRetryReady: noop, setUnansweredVoice: noop, setLoading: noop,
    setError: text => { state.error = text; }, setErrorCode: code => { state.code = code; },
    stopSpeaking: noop, setSpeaking: noop, setInput: text => { state.input = text; },
    setMessages: update => { state.messages = update(state.messages); },
    blockLiveTutoring: async () => { state.blockedChecks++; return false; },
    addIslandXp: reward, onAskQuestion: reward,
    callAskApi: async () => { state.calls++; }, presentMeteredAsk: reward,
    isOnline: () => true, activePersonality: "encouraging",
  };
  scope.answerFromJournal = callback("answerFromJournal", scope);
  await callback("send", scope)();
  assert.equal(scope.sendLock.current, false);
  assert.equal(state.rewardAttempts, 0);
  assert.equal(state.calls, 0);
  return state;
}
async function run() {
  const app = fixture();
  let reads = 0;
  const read = app.storage.multiGet;
  app.storage.multiGet = (...args) => { reads++; return read(...args); };
  assert.equal(await app.reply("Explain photosynthesis to me"), null);
  assert.equal(reads, 0);
  await app.archive.findPage("garden", null);
  const before = new Map(app.store);
  app.storage.setItem = async () => { throw Error("disk full"); };
  await assert.rejects(app.reply("What does the garden note mean?"), /disk full/);
  assert.deepEqual(app.store, before);
  assert.equal(await app.reply("Explain photosynthesis to me"), null);
  const clue = "What does the garden note mean?";
  const earned = await submit(clue);
  assert.equal(earned.error, null);
  assert.equal(earned.blockedChecks, 0);
  assert.equal(earned.input, "");
  assert.equal(earned.messages.length, 2);
  assert.deepEqual(earned.messages.map(message => [message.role, message.novaIntrusion]), [
    ["user", true], ["assistant", true],
  ]);
  assert.equal(earned.messages[0].text, clue);
  assert.ok(earned.messages[1].text);
  const waiting = await submit(clue, {transcriptLoaded: false});
  assert.equal(waiting.messages.length, 0);
  assert.equal(waiting.storyCalls, 0);
  assert.equal(waiting.input, clue);
  const failed = await submit(clue, {diskFull: true});
  assert.equal(failed.messages.length, 0);
  assert.equal(failed.input, clue);
  assert.equal(failed.error, "Couldn’t read the saved page. Try again.");
  const regular = await submit("Explain photosynthesis to me");
  assert.equal(regular.code, "AI_MONTHLY_LIMIT_REACHED");
  assert.equal(regular.messages.length, 0);
  console.log("PASS: local questions stay free, separate from live tutoring gates and repeatable earnings.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
