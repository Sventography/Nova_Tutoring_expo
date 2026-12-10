"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "app/_lib/audioRoute.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function("exports", "module", js)(mod.exports, mod);
const { playbackAudioMode, recordingAudioMode } = mod.exports;

const playback = playbackAudioMode();
const recording = recordingAudioMode();
assert.equal(playback.allowsRecordingIOS, false);
assert.equal(playback.playsInSilentModeIOS, true);
assert.equal(playback.playThroughEarpieceAndroid, false);
assert.equal(playback.interruptionModeIOS, 1, "DoNotMix selects the Playback category, which uses the loudspeaker");
assert.equal(recording.allowsRecordingIOS, true);
assert.equal(recording.playsInSilentModeIOS, true, "PlayAndRecord is rejected on iOS unless silent-mode playback is allowed");

const voice = fs.readFileSync(path.join(__dirname, "..", "app/_lib/askVoice.ts"), "utf8");
const begin = voice.slice(voice.indexOf("export async function beginRecording"), voice.indexOf("export async function finishRecording"));
const finish = voice.slice(voice.indexOf("export async function finishRecording"), voice.indexOf("export async function discardRecording"));
const discard = voice.slice(voice.indexOf("export async function discardRecording"), voice.indexOf("export async function speakAnswer"));
const speak = voice.slice(voice.indexOf("export async function speakAnswer"), voice.indexOf("export function stopSpeaking"));

assert.ok(begin.includes("enableRecordingAudio()"));
assert.ok(begin.includes("releaseSpeakerPrime()"));
assert.equal(begin.includes("enablePlaybackAudio"), false);
assert.ok(finish.indexOf("stopAndUnloadAsync()") < finish.indexOf("enablePlaybackAudio()"));
assert.ok(discard.indexOf("stopAndUnloadAsync()") < discard.indexOf("enablePlaybackAudio()"));
assert.ok(speak.indexOf("primeLoudspeaker()") < speak.indexOf("Speech.speak"));
assert.ok(speak.includes("volume: 1"));
assert.equal(speak.includes("volume: 0"), false);
assert.equal(voice.includes("volume: 0"), false);
assert.ok(voice.includes("volume: 1"));
assert.ok(voice.includes("setVolumeAsync(1)"));
assert.ok(voice.includes("isLooping: true"));
assert.ok(voice.includes('Platform.OS !== "ios"'));
assert.ok(speak.includes("playsInSilentModeIOS") || voice.includes("playbackAudioMode()"));
assert.ok(speak.includes("useApplicationAudioSession: true"));

const root = path.join(__dirname, "..");
const guitar = fs.readFileSync(path.join(root, "app/components/useGuitarVoices.ts"), "utf8");
assert.match(guitar, /allowsRecordingIOS:\s*false/);
assert.match(guitar, /volume:\s*0\.85/);
assert.equal(guitar.includes("allowsRecordingIOS: true"), false);
const night = fs.readFileSync(path.join(root, "app/night-studio.tsx"), "utf8");
assert.equal(night.includes("allowsRecordingIOS: true"), false);
const harmony = fs.readFileSync(path.join(root, "app/components/HarmonyPlayback.tsx"), "utf8");
assert.match(harmony, /volume:\s*0\.65/);
assert.equal(harmony.includes("allowsRecordingIOS: true"), false);
const sounds = fs.readFileSync(path.join(root, "components/SoundBar.tsx"), "utf8");
assert.match(sounds, /allowsRecordingIOS:\s*false/);
assert.match(sounds, /playThroughEarpieceAndroid:\s*false/);

const ask = fs.readFileSync(path.join(__dirname, "..", "app/(tabs)/ask.tsx"), "utf8");
const present = ask.slice(ask.indexOf("const presentMeteredAsk"), ask.indexOf("const blockLiveTutoring"));
assert.match(present, /if \(spokenRepliesRef\.current && answer\.trim\(\)\)/);
assert.ok(present.includes("speakAnswer(answer"));

console.log("PASS: read-aloud uses the loudspeaker playback route, and recording mode is only for the microphone.");
