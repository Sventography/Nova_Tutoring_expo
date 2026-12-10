const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relativePath) {
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const module = { exports: {} };
  new Function("module", "exports", "require", compiled.outputText)(module, module.exports, require);
  return module.exports;
}

const guitar = load("features/creativeIsland/guitar.ts");
const expected = {
  standard: [40, 45, 50, 55, 59, 64],
  "drop-d": [38, 45, 50, 55, 59, 64],
  "drop-c": [36, 43, 48, 53, 57, 62],
  dadgad: [38, 45, 50, 55, 57, 62],
  "open-g": [38, 43, 50, 55, 59, 62],
  "open-d": [38, 45, 50, 54, 57, 62],
};

assert.equal(guitar.GUITAR_TUNINGS.length, 6);
for (const [id, open] of Object.entries(expected)) {
  assert.deepEqual(guitar.guitarTuning(id).midi, open);
  for (let string = 0; string < 6; string++) {
    for (let fret = 0; fret <= 12; fret++) {
      const midi = guitar.guitarMidi(id, string, fret);
      assert.equal(midi, open[string] + fret);
      const heardHz = guitar.guitarHz(guitar.STANDARD_MIDI[string]) * guitar.guitarRate(id, string, fret);
      assert.ok(Math.abs(heardHz - guitar.guitarHz(midi)) < 1e-9, `${id} ${string} ${fret} audio pitch`);
    }
    assert.equal(guitar.guitarMidi(id, string, 12) - guitar.guitarMidi(id, string, 0), 12);
  }
}
assert.equal(guitar.guitarNote(69), "A4");
assert.equal(guitar.guitarHz(69), 440);
assert.equal(guitar.guitarNote(guitar.guitarMidi("drop-c", 0, 0)), "C2");
assert.ok(guitar.guitarRate("drop-c", 0, 0) < 1, "Dropped strings must actually sound lower");
assert.equal(guitar.guitarRate("standard", 5, 12), 2);
for (const input of [["bad", 0, 0], ["standard", -1, 0], ["standard", 6, 0], ["standard", 1.5, 0], ["standard", 0, -1], ["standard", 0, 13], ["standard", 0, NaN]]) {
  assert.throws(() => guitar.guitarMidi(...input), RangeError);
  assert.throws(() => guitar.guitarRate(...input), RangeError);
}
for (const note of [-1, 128, NaN, 69.5]) assert.throws(() => guitar.guitarNote(note), RangeError);

const chordPitchClasses = { Em: [4, 7, 11], Am: [0, 4, 9], C: [0, 4, 7], G: [2, 7, 11], D: [2, 6, 9] };
for (const chord of guitar.STANDARD_CHORDS) {
  guitar.assertGuitarShape(chord.frets);
  const heard = [...new Set(guitar.guitarStrum(chord.frets, "down").map((string) => guitar.guitarMidi("standard", string, chord.frets[string]) % 12))].sort((a, b) => a - b);
  assert.deepEqual(heard, chordPitchClasses[chord.name], `${chord.name} must contain the advertised triad`);
}
assert.deepEqual(guitar.guitarStrum([-1, 0, 2, 2, 1, 0], "down"), [1, 2, 3, 4, 5]);
assert.deepEqual(guitar.guitarStrum([-1, 0, 2, 2, 1, 0], "up"), [5, 4, 3, 2, 1]);
assert.deepEqual(guitar.guitarStrum([-1, -1, -1, -1, -1, -1], "down"), []);
assert.throws(() => guitar.guitarStrum([0], "down"), RangeError);
assert.throws(() => guitar.guitarStrum([0, 0, 0, 0, 0, 13], "down"), RangeError);
assert.throws(() => guitar.guitarStrum(guitar.OPEN_SHAPE, "sideways"), RangeError);
assert.deepEqual(guitar.guitarCrossedStrings(0, 5), [1, 2, 3, 4, 5]);
assert.deepEqual(guitar.guitarCrossedStrings(5, 0), [4, 3, 2, 1, 0]);
assert.deepEqual(guitar.guitarCrossedStrings(2, 2), []);
assert.equal(guitar.guitarStringAt(-50, 216), 0);
assert.equal(guitar.guitarStringAt(300, 216), 5);
assert.equal(guitar.guitarStringAt(72, 216), 2);
assert.equal(guitar.guitarStringAt(NaN, 0), 0);
console.log("Creative guitar: all tunings, 468 pitches, chord voicings, strum order, and input boundaries passed.");
