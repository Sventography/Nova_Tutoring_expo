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
assert.match(voice, /Promise\.race/);
assert.match(voice, /AUDIO_ROUTE_TIMEOUT_MS = 4_000/);
assert.match(voice, /audio route change timed out/);
assert.match(voice, /deleteAsync\(uri, \{ idempotent: true \}\)/);

const primeB64 = voice.match(/const SPEAKER_PRIME_WAV =\s*"([^"]+)"/);
assert.ok(primeB64, "speaker prime is an inline base64 WAV");
const prime = Buffer.from(primeB64[1], "base64");
assert.equal(prime.subarray(0, 4).toString("ascii"), "RIFF");
assert.equal(prime.subarray(8, 12).toString("ascii"), "WAVE");
assert.equal(prime.readUInt16LE(20), 1, "PCM");
assert.equal(prime.readUInt16LE(22), 1, "mono");
assert.equal(prime.readUInt32LE(24), 8000);
assert.equal(prime.readUInt16LE(34), 8, "8-bit stays small");
const primeSamples = prime.readUInt32LE(40);
assert.ok(primeSamples / 8000 >= 1, "at least one second, so the loop is not restarted dozens of times a second");
assert.equal(prime.length, 44 + primeSamples);
assert.equal(prime.length, 8044);
assert.match(voice, /SPEAKER_PRIME_BYTES = 8_044/);
assert.match(voice, /nova-speaker-prime-v2\.wav/);
assert.match(voice, /info\.size !== SPEAKER_PRIME_BYTES/);
assert.match(voice, /deleteAsync\(legacy, \{ idempotent: true \}\)/);
assert.match(voice, /nova-speaker-prime\.wav/);
for (let i = 44; i < prime.length; i += 1) {
  assert.equal(prime[i], 128, "unsigned 8-bit silence is the zero level");
}

const root = path.join(__dirname, "..");
const guitar = fs.readFileSync(path.join(root, "app/components/useGuitarVoices.ts"), "utf8");
assert.match(guitar, /allowsRecordingIOS:\s*false/);
assert.match(guitar, /volume:\s*0\.85/);
assert.equal(guitar.includes("allowsRecordingIOS: true"), false);
const night = fs.readFileSync(path.join(root, "app/night-studio.tsx"), "utf8");
assert.equal(night.includes("allowsRecordingIOS: true"), false);
const harmony = fs.readFileSync(path.join(root, "app/components/HarmonyPlayback.tsx"), "utf8");
const voices = fs.readFileSync(path.join(root, "features/discover/harmonyVoices.ts"), "utf8");
assert.match(harmony, /new HarmonyVoices/);
assert.match(voices, /enablePlaybackAudio\(\)/);
assert.match(voices, /volume:\s*0\.58/);
assert.equal(voices.includes("allowsRecordingIOS: true"), false);
assert.equal(harmony.includes("allowsRecordingIOS: true"), false);
const sounds = fs.readFileSync(path.join(root, "components/SoundBar.tsx"), "utf8");
assert.match(sounds, /allowsRecordingIOS:\s*false/);
assert.match(sounds, /playThroughEarpieceAndroid:\s*false/);

const ask = fs.readFileSync(path.join(__dirname, "..", "app/(tabs)/ask.tsx"), "utf8");
const present = ask.slice(ask.indexOf("const presentMeteredAsk"), ask.indexOf("const blockLiveTutoring"));
assert.match(present, /if \(spokenRepliesRef\.current && answer\.trim\(\)\)/);
assert.ok(present.includes("speakAnswer(answer"));

console.log("PASS: read-aloud uses the loudspeaker playback route, and recording mode is only for the microphone.");
