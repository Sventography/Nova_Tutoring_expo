// Run after npm ci: node scripts/test-guitar-neck.cjs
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
  assert.equal(output.diagnostics.length, 0, filename + " " + output.diagnostics.map((item) => item.messageText).join("; "));
  const exports = {};
  new Function("exports", "require", output.outputText)(exports, (name) => {
    throw new Error("unexpected import " + name);
  });
  return exports;
}

const neck = load(path.join(root, "app/_lib/guitarNeck.ts"));
const tone = load(path.join(root, "app/_lib/guitarTone.ts"));

assert.deepEqual([...neck.STRING_MIDI], [...tone.OPEN_STRING_MIDI]);
assert.deepEqual([...neck.STRING_MIDI], [40, 45, 50, 55, 59, 64]);
assert.equal(neck.noteLabel(neck.midiAt(0, 0)), "E2");
assert.equal(neck.noteLabel(neck.midiAt(1, 0)), "A2");
assert.equal(neck.noteLabel(neck.midiAt(2, 0)), "D3");
assert.equal(neck.noteLabel(neck.midiAt(3, 0)), "G3");
assert.equal(neck.noteLabel(neck.midiAt(4, 0)), "B3");
assert.equal(neck.noteLabel(neck.midiAt(5, 0)), "E4");
assert.equal(neck.noteLabel(neck.midiAt(1, 4)), "C♯3");
assert.equal(neck.noteLabel(neck.midiAt(2, 1)), "E♭3");
assert.equal(neck.playbackRate(0), 1);
assert.equal(neck.playbackRate(12), 2);
assert.ok(Math.abs(neck.playbackRate(7) - 2 ** (7 / 12)) < 1e-12);
assert.throws(() => neck.playbackRate(13));
assert.throws(() => neck.midiAt(6, 0));
assert.throws(() => neck.midiAt(0, -1));

const ePositions = neck.matchingPositions(40);
assert.equal(ePositions.length, 8);
for (const spot of [{ string: 0, fret: 0 }, { string: 0, fret: 12 }, { string: 5, fret: 0 }, { string: 5, fret: 12 }, { string: 1, fret: 7 }]) {
  assert.ok(ePositions.some((item) => item.string === spot.string && item.fret === spot.fret), JSON.stringify(spot));
}
for (const spot of ePositions) assert.equal((neck.midiAt(spot.string, spot.fret) - 40) % 12, 0);
assert.equal(neck.matchingPositions(60).every((spot) => neck.pitchClass(neck.midiAt(spot.string, spot.fret)) === 0), true);

const famous = {
  "C:major": [-1, 3, 2, 0, 1, 0],
  "G:major": [3, 2, 0, 0, 0, 3],
  "E:major": [0, 2, 2, 1, 0, 0],
  "D:major": [-1, -1, 0, 2, 3, 2],
  "A:major": [-1, 0, 2, 2, 2, 0],
  "F:major": [1, 3, 3, 2, 1, 1],
  "A:minor": [-1, 0, 2, 2, 1, 0],
  "E:minor": [0, 2, 2, 0, 0, 0],
  "D:minor": [-1, -1, 0, 2, 3, 1],
};
for (const [key, expected] of Object.entries(famous)) {
  const [root, quality] = key.split(":");
  assert.deepEqual([...neck.chordFrets(root, quality)], expected, key);
}

const flavors = new Set();
const novas = new Set();
for (const root of neck.ROOTS) {
  for (const quality of ["major", "minor"]) {
    const frets = neck.chordFrets(root.id, quality);
    assert.equal(frets.length, 6, root.id + quality);
    const sounding = [];
    for (let i = 0; i < frets.length; i += 1) {
      assert.ok(frets[i] >= -1 && frets[i] <= 12, root.id + quality);
      if (frets[i] >= 0) sounding.push((neck.STRING_MIDI[i] + frets[i]) % 12);
    }
    assert.ok(sounding.length >= 3, root.id + quality);
    const third = quality === "major" ? 4 : 3;
    const triad = new Set([(root.pc + 0) % 12, (root.pc + third) % 12, (root.pc + 7) % 12]);
    assert.deepEqual([...new Set(sounding)].sort(), [...triad].sort(), root.id + " " + quality);
    const mood = neck.chordMood(root.id, quality);
    assert.equal(mood.feel, quality === "major" ? "Bright, happy, and confident." : "Sad, moody, and reflective.");
    assert.ok(mood.flavor.length > 12 && mood.flavor.length < 90, mood.flavor);
    assert.ok(mood.nova.length > 12 && mood.nova.length < 120, mood.nova);
    assert.equal(mood.flavor.includes("\n"), false);
    assert.equal(mood.nova.includes("\n"), false);
    flavors.add(mood.flavor);
    novas.add(mood.nova);
  }
}
assert.equal(flavors.size, 24);
assert.equal(novas.size, 24);
assert.throws(() => neck.chordFrets("H", "major"));
assert.throws(() => neck.chordMood("C", "dim"));

assert.deepEqual(neck.strumOrder("down", [5, 0, 2, 0]), [0, 2, 5]);
assert.deepEqual(neck.strumOrder("up", neck.soundingStrings([-1, 0, 2, 2, 2, 0])), [5, 4, 3, 2, 1]);
assert.deepEqual(neck.strumPath([0, 5]), [0, 1, 2, 3, 4, 5]);
assert.deepEqual(neck.strumPath([5, 0]), [5, 4, 3, 2, 1, 0]);
assert.deepEqual(neck.strumPath([0, 2, 5]), [0, 1, 2, 3, 4, 5]);
assert.deepEqual(neck.strumPath([2]), [2]);
assert.equal(neck.STRUM_GAP_MS >= 30 && neck.STRUM_GAP_MS <= 70, true);

assert.deepEqual(neck.barreSpan(neck.chordFrets("F", "major")), { fret: 1, from: 0, to: 5 });
assert.deepEqual(neck.barreSpan(neck.chordFrets("Bb", "major")), { fret: 1, from: 1, to: 5 });
assert.deepEqual(neck.barreSpan(neck.chordFrets("A", "major")), { fret: 2, from: 2, to: 4 });
assert.equal(neck.barreSpan(neck.chordFrets("C", "major")), null);
assert.equal(neck.barreSpan(neck.chordFrets("D", "major")), null);
assert.equal(neck.barreSpan(neck.chordFrets("E", "major")), null);

let seed = 99;
let previous = null;
const qualities = new Set();
const rootsSeen = new Set();
for (let i = 0; i < 36; i += 1) {
  const next = neck.mysteryAfter(seed, previous);
  assert.notEqual(next.key, previous);
  assert.equal(next.key, next.root + ":" + next.quality);
  qualities.add(next.quality);
  rootsSeen.add(next.root);
  previous = next.key;
  seed = next.nextSeed;
}
assert.equal(qualities.size, 2);
assert.ok(rootsSeen.size >= 8);

assert.equal(neck.earReward(null, true, 0), neck.GUITAR_EAR_XP);
assert.equal(neck.earReward(null, true, neck.GUITAR_EAR_XP_VISITS - 1), 5);
assert.equal(neck.earReward(null, true, neck.GUITAR_EAR_XP_VISITS), 0);
assert.equal(neck.earReward("account-id", true, 0), 0);
assert.equal(neck.earReward(null, false, 0), 0);
assert.equal(neck.GUITAR_EAR_XP, 5);

assert.equal(tone.GUITAR_ASSET_BYTES, 0);
assert.equal(tone.GUITAR_SAMPLE_RATE, 44100);
assert.ok(tone.GUITAR_TONE_SECONDS >= 1.6 && tone.GUITAR_TONE_SECONDS <= 2.4);
assert.ok(tone.guitarBufferBytes() < 1_200_000);
assert.match(tone.GUITAR_TONE_SOURCE, /Karplus/);
assert.match(tone.GUITAR_TONE_SOURCE, /1983/);
const waves = new Set();
for (let index = 0; index < 6; index += 1) {
  const wav = tone.synthesizeString(index);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (at, length) => String.fromCharCode(...wav.slice(at, at + length));
  assert.equal(tag(0, 4), "RIFF");
  assert.equal(tag(8, 4), "WAVE");
  assert.equal(view.getUint32(24, true), tone.GUITAR_SAMPLE_RATE);
  assert.equal(view.getInt16(44, true), 0);
  assert.equal(view.getInt16(wav.length - 2, true), 0);
  const hz = pitchHz(wav, tone.GUITAR_SAMPLE_RATE);
  const expected = tone.midiHz(tone.OPEN_STRING_MIDI[index]);
  assert.ok(Math.abs(hz - expected) / expected < 0.012, index + " heard " + hz.toFixed(2) + " expected " + expected.toFixed(2));
  const early = rms(wav, 0.01, 0.05);
  const late = rms(wav, 1.45, 1.7);
  assert.ok(early > late * 1.4, index + " early " + early + " late " + late);
  waves.add(Buffer.from(wav).toString("base64"));
  assert.equal(tone.synthesizeString(index), wav);
}
assert.equal(waves.size, 6);
assert.equal(tone.cachedGuitarStrings(), 6);
assert.throws(() => tone.synthesizeString(6));
assert.throws(() => tone.midiHz(12.5));

const screen = fs.readFileSync(path.join(root, "app/components/GuitarNeckStudio.tsx"), "utf8");
const route = fs.readFileSync(path.join(root, "app/guitar-neck.tsx"), "utf8");
const tabs = fs.readFileSync(path.join(root, "app/(tabs)/_layout.tsx"), "utf8");
const discover = fs.readFileSync(path.join(root, "app/(tabs)/discover.tsx"), "utf8");
assert.match(screen, /useGuitarVoices/);
assert.match(screen, /addIslandXp/);
assert.match(screen, /earReward/);
assert.doesNotMatch(screen, /supabase\.from|verifiedWalletRequest/);
assert.match(screen, /accessibilityLabel="Back"/);
assert.match(route, /GuitarNeckStudio/);
assert.match(route, /\/\(tabs\)\/discover/);
assert.equal(fs.existsSync(path.join(root, "app/night-studio.tsx")), false);
assert.equal(tabs.includes("guitar-neck"), false);
assert.equal(discover.includes("Night Studio"), false);
assert.equal(discover.includes("/night-studio"), false);
assert.ok(fs.existsSync(path.join(root, "app/components/GuitarFretboard.tsx")));
assert.ok(fs.existsSync(path.join(root, "features/lightingLab/LightingLab.tsx")));

console.log("guitar neck checks passed");

function pitchHz(wav, sampleRate) {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const start = 44 + Math.floor(sampleRate * 0.12) * 2;
  const length = Math.floor(sampleRate * 0.18);
  const samples = [];
  for (let i = 0; i < length; i += 1) samples.push(view.getInt16(start + i * 2, true));
  let bestLag = 0;
  let best = -Infinity;
  const minLag = Math.floor(sampleRate / 900);
  const maxLag = Math.floor(sampleRate / 70);
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let sum = 0;
    for (let i = 0; i < samples.length - lag; i += 2) sum += samples[i] * samples[i + lag];
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return sampleRate / bestLag;
}

function rms(wav, fromSec, toSec) {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const sampleRate = tone.GUITAR_SAMPLE_RATE;
  const from = 44 + Math.floor(sampleRate * fromSec) * 2;
  const to = 44 + Math.floor(sampleRate * toSec) * 2;
  let sum = 0;
  let count = 0;
  for (let i = from; i < to; i += 2) {
    const sample = view.getInt16(i, true);
    sum += sample * sample;
    count += 1;
  }
  return Math.sqrt(sum / count);
}
