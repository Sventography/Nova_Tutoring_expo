// Run after npm ci: node scripts/test-singing-coach.cjs
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");

function load(filename) {
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(output.diagnostics.length, 0, filename + " " + (output.diagnostics || []).map((item) => item.messageText).join("; "));
  const exports = {};
  new Function("exports", "require", output.outputText)(exports, (name) => {
    if (name.startsWith(".")) {
      const resolved = path.resolve(path.dirname(filename), name.endsWith(".ts") ? name : name + ".ts");
      return load(resolved);
    }
    throw new Error("unexpected import " + name + " from " + filename);
  });
  return exports;
}

function sine(frequencyHz, sampleRate, length, amplitude = 0.4) {
  const frame = new Float32Array(length);
  for (let i = 0; i < length; i++) frame[i] = amplitude * Math.sin((2 * Math.PI * frequencyHz * i) / sampleRate);
  return frame;
}

function centsFrequency(baseHz, cents) {
  return baseHz * Math.pow(2, cents / 1200);
}

function voicedSamples(frequencyHz, targetMidi, count, hopMs = 40) {
  const midiExact = 69 + 12 * Math.log2(frequencyHz / 440);
  const midiNote = Math.round(midiExact);
  const reading = {
    frequencyHz,
    confidence: 0.93,
    noteName: "X",
    midiNote,
    centsOffset: (midiExact - midiNote) * 100,
  };
  return Array.from({ length: count }, (_, index) => ({
    timeMs: index * hopMs,
    targetMidi,
    reading,
  }));
}

const pitch = load(path.join(root, "features/singingCoach/pitchDetector.ts"));
const analysis = load(path.join(root, "features/singingCoach/vocalAnalysis.ts"));
const teacher = load(path.join(root, "features/singingCoach/teacherFeedback.ts"));
const exercises = load(path.join(root, "features/singingCoach/exercises.ts"));
const demo = load(path.join(root, "features/singingCoach/demoTake.ts"));
const wav = load(path.join(root, "features/singingCoach/wavPcm.ts"));
const cleanup = load(path.join(root, "features/singingCoach/micCleanup.ts"));

const sampleRate = 16000;
const frameSize = 2048;

const a4 = pitch.detectPitch(sine(440, sampleRate, frameSize), sampleRate);
assert.ok(Math.abs(a4.frequencyHz - 440) < 3, "A4 frequency " + a4.frequencyHz);
assert.equal(a4.noteName, "A4");
assert.equal(a4.midiNote, 69);
assert.ok(a4.confidence > 0.7);
assert.ok(Math.abs(a4.centsOffset) < 12);

const c4 = pitch.detectPitch(sine(261.63, sampleRate, frameSize), sampleRate);
assert.ok(Math.abs(c4.frequencyHz - 261.63) < 3, "C4 frequency " + c4.frequencyHz);
assert.equal(c4.noteName, "C4");
assert.equal(c4.midiNote, 60);

const flatHz = centsFrequency(440, -35);
const flat = pitch.detectPitch(sine(flatHz, sampleRate, frameSize), sampleRate);
assert.ok(Math.abs(flat.frequencyHz - flatHz) < 3, "flat frequency " + flat.frequencyHz);
assert.ok(pitch.centsBetween(flat.frequencyHz, 440) < -28);
assert.ok(pitch.centsBetween(flat.frequencyHz, 440) > -42);

const sharpHz = centsFrequency(440, 40);
const sharp = pitch.detectPitch(sine(sharpHz, sampleRate, frameSize), sampleRate);
assert.ok(Math.abs(sharp.frequencyHz - sharpHz) < 3, "sharp frequency " + sharp.frequencyHz);
assert.ok(pitch.centsBetween(sharp.frequencyHz, 440) > 32);
assert.ok(pitch.centsBetween(sharp.frequencyHz, 440) < 48);

const silence = pitch.detectPitch(new Float32Array(frameSize), sampleRate);
assert.equal(silence.frequencyHz, 0);
assert.equal(silence.confidence, 0);
assert.equal(silence.noteName, "");

const noise = new Float32Array(frameSize);
for (let i = 0; i < frameSize; i++) noise[i] = (Math.sin(i * 12.9898) * 43758.5453) % 1 * 0.004;
const gated = pitch.detectPitch(noise, sampleRate);
assert.equal(gated.frequencyHz, 0, "quiet room noise must not produce a pitch");

const inTuneAttempt = analysis.analyzeVocalAttempt(voicedSamples(440, 69, 24));
assert.ok(inTuneAttempt.accuracyPct >= 95, "in-tune accuracy " + inTuneAttempt.accuracyPct);
assert.equal(inTuneAttempt.pitchTendency, "in-tune");
assert.ok(inTuneAttempt.stabilityScore >= 80);
assert.ok(inTuneAttempt.longestSteadyHoldMs >= 800);
assert.match(inTuneAttempt.coachSummary.whatWentWell, /steady|target|hold|ear|pitch/i);

const flatAttempt = analysis.analyzeVocalAttempt(voicedSamples(flatHz, 69, 24));
assert.equal(flatAttempt.pitchTendency, "flat");
assert.ok(flatAttempt.averageCentsOffset < -28);
assert.match(flatAttempt.coachSummary.diagnosis, /flat/);
assert.ok(flatAttempt.coachSummary.tips.length >= 2);

const sharpAttempt = analysis.analyzeVocalAttempt(voicedSamples(sharpHz, 69, 24));
assert.equal(sharpAttempt.pitchTendency, "sharp");
assert.ok(sharpAttempt.averageCentsOffset > 32);
assert.match(sharpAttempt.coachSummary.diagnosis, /sharp/);

const pitchySamples = [];
for (let i = 0; i < 30; i++) {
  const wobble = i % 2 === 0 ? 48 : -46;
  pitchySamples.push(...voicedSamples(centsFrequency(440, wobble), 69, 1, 40).map((sample) => ({
    ...sample,
    timeMs: i * 40,
  })));
}
const pitchyAttempt = analysis.analyzeVocalAttempt(pitchySamples);
assert.equal(pitchyAttempt.pitchTendency, "pitchy");
assert.ok(pitchyAttempt.stabilityScore < 50);
assert.match(pitchyAttempt.coachSummary.diagnosis, /wavered|pitchiness/i);

const silentAttempt = analysis.analyzeVocalAttempt([
  { timeMs: 0, targetMidi: 69, reading: pitch.SILENCE_READING },
  { timeMs: 40, targetMidi: 69, reading: pitch.SILENCE_READING },
]);
assert.equal(silentAttempt.voicedFrames, 0);
assert.equal(silentAttempt.accuracyPct, 0);
assert.match(silentAttempt.coachSummary.diagnosis, /No voice was detected|silent/i);
const silentFeedback = teacher.buildLocalTeacherFeedback("Match the Note", silentAttempt);
assert.doesNotMatch(silentFeedback.metricsLine, /on pitch/);
assert.doesNotMatch(silentFeedback.metricsLine, /pitchy/);
assert.match(silentFeedback.metricsLine, /No voice detected|silent take/i);

const drift = [
  ...voicedSamples(440, 69, 10).map((sample, index) => ({ ...sample, timeMs: index * 40 })),
  ...voicedSamples(centsFrequency(440, 38), 69, 10).map((sample, index) => ({ ...sample, timeMs: 400 + index * 40 })),
];
const driftAttempt = analysis.analyzeVocalAttempt(drift);
assert.match(driftAttempt.coachSummary.diagnosis, /drifted sharp|sharp/);

assert.equal(exercises.SINGING_EXERCISES.length, 4);
assert.equal(exercises.exerciseById("five-note-scale").notesFor("medium").length, 5);
assert.equal(exercises.exerciseById("interval-jump").notesFor("low")[1].midi - exercises.exerciseById("interval-jump").notesFor("low")[0].midi, 7);

const demoSamples = demo.buildDemoSamples(exercises.exerciseById("match-the-note").notesFor("medium"));
assert.ok(demoSamples.length > 10);
const demoAnalysis = analysis.analyzeVocalAttempt(demoSamples);
assert.ok(demoAnalysis.voicedFrames > 0);
assert.ok(demoAnalysis.coachSummary.tips.length >= 2);
const scaleDemo = demo.buildDemoSamples(exercises.exerciseById("five-note-scale").notesFor("medium"));
assert.match(analysis.analyzeVocalAttempt(scaleDemo).coachSummary.diagnosis, /target notes/);

const local = teacher.buildLocalTeacherFeedback("Match the Note", flatAttempt);
assert.equal(local.source, "local");
assert.match(local.body, /flat/);
assert.match(local.metricsLine, /cents flat/);
assert.ok(local.tips.length >= 2);

const toneSource = fs.readFileSync(path.join(root, "features/singingCoach/referenceTone.ts"), "utf8");
assert.match(toneSource, /referenceToneWav/);
assert.match(toneSource, /playReferenceTone/);

const screen = fs.readFileSync(path.join(root, "features/singingCoach/SingingCoach.tsx"), "utf8");
const route = fs.readFileSync(path.join(root, "app/singing-coach.tsx"), "utf8");
const discover = fs.readFileSync(path.join(root, "app/(tabs)/discover.tsx"), "utf8");
const studio = fs.readFileSync(path.join(root, "app/night-studio.tsx"), "utf8");
const tabs = fs.readFileSync(path.join(root, "app/(tabs)/_layout.tsx"), "utf8");
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
const config = fs.readFileSync(path.join(root, "app.config.js"), "utf8");
assert.match(route, /SingingCoach/);
assert.match(screen, /Play Reference Note/);
assert.match(screen, /Try Demo Take/);
assert.match(screen, /in-tune/);
assert.match(discover, /\["Learn to Sing", "\/singing-coach"\]/);
assert.match(studio, /\/singing-coach/);
assert.equal(tabs.includes("singing-coach"), false);
assert.equal(appJson.expo.ios.buildNumber, "115");
assert.match(config, /NSMicrophoneUsageDescription/);
assert.match(config, /buildNumber:\s*"115"/);

function pcmWav({ sampleRate = 16000, samples, dataSize = null }) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (at, text) => { for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i); };
  tag(0, "RIFF"); view.setUint32(4, bytes.length - 8, true); tag(8, "WAVE");
  tag(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, "data"); view.setUint32(40, dataSize == null ? samples.length * 2 : dataSize, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i], true);
  return bytes;
}

const liveChunk = new Int16Array(8);
for (let i = 0; i < liveChunk.length; i++) liveChunk[i] = 1000 + i;
const openWav = wav.parseWavPcm(pcmWav({ samples: liveChunk, dataSize: 0 }));
assert.ok(openWav, "iOS live WAV with data size 0 should still parse");
assert.equal(openWav.sampleRate, 16000);
assert.equal(openWav.samples.length, liveChunk.length);
assert.ok(Math.abs(openWav.samples[0] - 1000 / 32768) < 1e-6);

async function testStartupCleanup() {
  const calls = [];
  const recording = {
    uri: "file://tmp/singing-failed.wav",
    async stopAndUnloadAsync() { calls.push("unload"); },
    getURI() { return this.uri; },
  };
  await cleanup.cleanupFailedMicStart(
    recording,
    async (uri) => { calls.push("delete:" + uri); },
    async () => { calls.push("playback"); },
  );
  assert.deepEqual(calls, ["unload", "delete:file://tmp/singing-failed.wav", "playback"]);

  const prepareFailCalls = [];
  await cleanup.cleanupFailedMicStart(
    {
      async stopAndUnloadAsync() { prepareFailCalls.push("unload"); throw new Error("not prepared"); },
      getURI() { return null; },
    },
    async () => { prepareFailCalls.push("delete"); },
    async () => { prepareFailCalls.push("playback"); },
  );
  assert.deepEqual(prepareFailCalls, ["unload", "playback"]);

  const enableFailCalls = [];
  await cleanup.cleanupFailedMicStart(
    null,
    async () => { enableFailCalls.push("delete"); },
    async () => { enableFailCalls.push("playback"); },
  );
  assert.deepEqual(enableFailCalls, ["playback"]);
}

const micSource = fs.readFileSync(path.join(root, "features/singingCoach/micCapture.ts"), "utf8");
assert.match(micSource, /try \{[\s\S]*prepareToRecordAsync[\s\S]*startAsync/);
assert.match(micSource, /enablePlayAndRecordSpeaker/);
assert.match(micSource, /cleanupFailedMicStart/);
assert.match(screen, /AppState/);
assert.match(screen, /startingRef/);
assert.match(screen, /releaseMicSession/);
const webMic = fs.readFileSync(path.join(root, "features/singingCoach/micCapture.web.ts"), "utf8");
assert.match(webMic, /suspended/);
assert.match(webMic, /resume/);

testStartupCleanup().then(() => {
  console.log("singing coach checks passed");
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
