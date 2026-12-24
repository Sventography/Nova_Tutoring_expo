"use strict";
// Synthetic recording, fake iOS device and local HTTP fixtures. Exercise the
// screen's actual request and state handlers without Expo, a user or a server.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const read = p => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
function run(source, globals = {}) {
  const js = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
  }).outputText;
  const exports = {};
  new Function("exports", ...Object.keys(globals), js)(exports, ...Object.values(globals));
  return exports;
}

async function recordingChecks() {
  const calls = [];
  const removed = [];
  const route = run(read("app/_lib/audioRoute.ts"));
  let failStart = true;
  let failStop = false;
  class Recording {
    async prepareToRecordAsync() { calls.push("prepare"); }
    async startAsync() {
      calls.push("start");
      if (failStart) throw new Error("interruption");
      return {isRecording: true};
    }
    async stopAndUnloadAsync() {
      calls.push("release");
      if (failStop) throw new Error("no audio");
    }
    getURI() { return "file:///fixture.m4a"; }
  }
  const deps = {
    "expo-av": {Audio: {
      Recording, RecordingOptionsPresets: {HIGH_QUALITY: {}},
      async setAudioModeAsync(mode) { calls.push(mode.allowsRecordingIOS ? "mic" : "speaker"); },
    }},
    "react-native": {Platform: {OS: "ios"}},
    "expo-file-system/legacy": {async deleteAsync(uri) { removed.push(uri); }},
    "./audioRoute": route, "expo-speech": {}, "@react-native-async-storage/async-storage": {},
  };
  const helper = run(read("app/_lib/askVoice.ts"), {require: p => deps[p]});
  await assert.rejects(helper.beginRecording(), /interruption/);
  assert.deepEqual(calls.splice(0), ["mic","prepare","start","release","speaker"]);
  assert.deepEqual(removed.splice(0), ["file:///fixture.m4a"]);
  failStart = false;
  failStop = true;
  assert.equal(await helper.finishRecording(await helper.beginRecording()), null);
  assert.deepEqual(calls.splice(0), ["mic","prepare","start","release","speaker"]);
  assert.equal(removed.splice(0).length, 1);
  failStop = false;
  const clip = await helper.finishRecording(await helper.beginRecording());
  assert.deepEqual(clip, {uri: "file:///fixture.m4a", type: "audio/m4a", name: "question.m4a"});
  assert.deepEqual(calls.splice(0), ["mic","prepare","start","release","speaker"]);
  assert.equal(removed.length, 0);
  await helper.discardRecording(await helper.beginRecording());
  assert.equal(removed.length, 1);
  assert.deepEqual(calls.splice(0), ["mic","prepare","start","release","speaker"]);
}

const screen = read("app/(tabs)/ask.tsx");
const part = (start, end) => {
  const i = screen.indexOf(start), j = screen.indexOf(end, i + 1);
  assert.ok(i !== -1 && j > i, start);
  return screen.slice(i, j);
};
function simulation() {
  const noop = () => {};
  const ref = current => ({current});
  const state = {messages: [], calls: [], errors: [], responses: [], spoken: [], removed: [], storyCalls: []};
  const globals = {
    ...run(read("app/_lib/voiceTurn.ts")), ...run(read("app/_lib/askSafetyReply.ts")),
    useCallback: fn => fn,
    ASK_DISCLOSURE: "ask-openai-v1", BACKEND_BASE: "https://fixture.invalid",
    accountToken: "fake", accountId: "owner", currentAccount: ref("owner"),
    spokenRepliesRef: ref(true), screenActive: ref(true), voiceEpoch: ref(0), followVoice: ref(false),
    sendLock: ref(false), voiceStarting: ref(false), heldVoiceRef: ref(null), transcriptLoaded: true,
    blockLiveTutoring: async () => false, aiLimitReached: false, isOnline: () => true,
    // The archive resolver has its own earned-page tests. Model its two
    // outcomes here so the real voice handler can route either kind of turn.
    answerFromJournal: async user => {
      state.storyCalls.push(user);
      if (!state.archiveAnswer) return false;
      state.messages.push({...user, novaIntrusion: true}, {
        id: user.id + "-archive", role: "assistant", text: state.archiveAnswer, novaIntrusion: true,
      });
      return true;
    },
    stopSpeaking: noop, setSpeaking: noop, AppState: {currentState: "active"},
    speakAnswer: async text => state.spoken.push(text),
    setVoiceRetryReady: x => { state.retry = x; }, setUnansweredVoice: x => { state.unanswered = x; },
    setLoading: x => { state.busy = x; }, setTranscribing: noop, setError: x => state.errors.push(x),
    setErrorCode: noop, setMessages: f => { state.messages = f(state.messages); },
    activePersonality: "encouraging", validKeys: ["encouraging"], aiPeriodEnd: null,
    deleteRecordingFile: uri => state.removed.push(uri),
    askAchievementsServerBacked: true, refreshServerAskAchievements: async () => ({achievementIds: []}),
    onServerQuizAchievementsEligible: noop, refreshAiPlan: noop, applyAiUsageSnapshot: noop, addIslandXp: noop,
    emitCompanionActivity: noop, emitCompanionStudyContext: noop, recordPractice: noop,
    fetch: async (url, options) => {
      state.calls.push({url, options});
      const [status, body] = state.responses.shift();
      return new Response(JSON.stringify(body), {status});
    },
  };
  const {sendVoiceClip} = run([
    part("function askErrorText(", "type PersonalityOption ="),
    part("const presentMeteredAsk =", "const blockLiveTutoring ="),
    part("const holdVoiceClip =", "const submitRecording ="),
    "export { sendVoiceClip };",
  ].join("\n"), globals);
  const {visible} = run(`export function visible(messages, transcriptLoaded, purchasesReady) {
    ${part("const visibleMessages =", "useEffect(")}
    return visibleMessages;
  }`);
  const clip = {uri: "file:///fixture.m4a", blob: new Blob(["fake"]), name: "question.m4a"};
  const send = () => sendVoiceClip(globals.heldVoiceRef.current || clip);
  return {state, globals, send, visible};
}

async function screenChecks() {
  const {state, globals, send, visible} = simulation();
  const failure = [503, {ok: false, code: "VOICE_TRANSCRIPT_FAILED"}];
  const question = [200, {ok: true, transcript: "Where is the moon?"}];
  const answer = [200, {ok: true, answer: "It orbits Earth."}];
  state.responses.push(failure, failure, question, answer);
  for (let i=0; i<2; i++) {
    await send();
    assert.equal(state.retry, true);
    assert.equal(state.busy, false);
    assert.equal(state.messages.length, 0);
    assert.equal(state.removed.length, 0);
  }
  await Promise.all([send(), send()]);
  assert.equal(state.calls.length, 4);
  assert.deepEqual(state.calls.map(c => new URL(c.url).pathname),
    ["/api/ask/transcribe", "/api/ask/transcribe", "/api/ask/transcribe", "/api/ask"]);
  assert.equal(JSON.parse(state.calls[3].options.body).question, question[1].transcript);
  assert.deepEqual(state.removed, ["file:///fixture.m4a"]);
  assert.equal(state.retry, false);
  assert.equal(state.busy, false);
  assert.deepEqual(state.spoken, ["It orbits Earth."]);
  assert.equal(state.storyCalls.length, 1);
  assert.equal(state.storyCalls[0].text, question[1].transcript);
  assert.deepEqual(visible(state.messages, true, false).map(m => m.text), ["Where is the moon?", "It orbits Earth."]);
  assert.deepEqual(visible(state.messages, false, false), []);
  assert.deepEqual(visible([{role:"assistant",text:"intro"}], true, false), []);

  const missing = simulation();
  missing.state.responses.push(question, [200, {ok: true, answer: " "}]);
  await missing.send();
  assert.equal(missing.state.unanswered.text, question[1].transcript);
  assert.equal(missing.state.retry, false);
  assert.equal(missing.state.calls.length, 2);
  assert.equal(missing.state.busy, false);

  const safe = simulation();
  safe.state.responses.push([200, {ok: true, transcript: "Message hidden", safety_answer: "Try a different topic."}]);
  await safe.send();
  assert.equal(safe.state.calls.length, 1);
  assert.equal(safe.state.messages.length, 2);
  assert.equal(safe.state.storyCalls.length, 0, "transcription safety answers precede local story replies");

  const story = simulation();
  story.state.archiveAnswer = "I kept the page she asked me to keep.";
  story.state.responses.push([200, {ok: true, transcript: "What does the garden note mean?"}]);
  await story.send();
  assert.equal(story.state.calls.length, 1, "earned local replies never call the metered Ask endpoint");
  assert.equal(story.state.storyCalls.length, 1);
  assert.deepEqual(story.state.messages.map(message => [message.role, message.text]), [
    ["user", "What does the garden note mean?"], ["assistant", story.state.archiveAnswer],
  ]);
  assert.equal(story.state.busy, false);
  assert.equal(story.state.retry, false);
  assert.deepEqual(story.state.removed, ["file:///fixture.m4a"]);

  globals.screenActive.current = false;
  await send();
  assert.equal(state.calls.length, 4);
}
(async () => {
  await recordingChecks();
  await screenChecks();
  console.log("PASS: failed mic start, interrupted audio, retry, single Ask, local story, safety routing, receipt visibility and missing reply.");
})().catch(error => { console.error(error); process.exitCode = 1; });
