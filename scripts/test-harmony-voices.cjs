// Exercise the actual pool against fake iOS players. No device or external I/O.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, dependencies) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, id => {
    if (!(id in dependencies)) throw new Error("Unexpected dependency " + id);
    return dependencies[id];
  });
  return exports;
}

const files = new Set();
const players = new Set();
let routed = false;
let calls = 0;
let nextLoadFails = false;
let unlock;
let holdRoute = false;
const started = [];
class Sound {
  async loadAsync({uri}, options) {
    assert.equal(options.shouldPlay, false);
    assert.ok(files.has(uri));
    if (nextLoadFails) {
      nextLoadFails = false;
      throw new Error("simulated load error");
    }
    players.add(this);
  }
  async replayAsync() {
    assert.ok(routed && players.has(this));
    started.push(this);
    return {isLoaded: true};
  }
  async unloadAsync() { players.delete(this); }
  async stopAsync() { this.stopped = true; }
}
const {HarmonyVoices} = load("features/discover/harmonyVoices.ts", {
  "expo-av": {Audio: {Sound}},
  "expo-file-system/legacy": {
    cacheDirectory: "test-cache/",
    EncodingType: {Base64: "base64"},
    async writeAsStringAsync(file, base64) {
      assert.equal(Buffer.from(base64, "base64").toString("ascii", 0, 4), "RIFF");
      files.add(file);
    },
    async deleteAsync(file) { files.delete(file); },
  },
  "react-native": {Platform: {OS: "ios"}},
  "../../app/_lib/askVoice": {async enablePlaybackAudio() {
    calls++;
    if (holdRoute) await new Promise(r => { unlock = r; });
    routed = true;
  }},
  "../../app/_lib/harmonyAudio": load("app/_lib/harmonyAudio.ts", {}),
});

(async function test() {
  const notes = [];
  const play = pitch => notes.push(pitch);
  const keyboard = new HarmonyVoices("keyboard");
  await keyboard.warm([60, 64, 67]);
  assert.equal(calls, 0);
  assert.equal(started.length, 0);
  await Promise.all([60, 64, 67].map(n => keyboard.play([n], 0, play)));
  assert.equal(calls, 1);
  assert.deepEqual(notes, [60,64,67]);
  assert.equal(new Set(started).size, 3);
  await keyboard.play([60], 0, play);
  assert.equal(started[0], started[3]);
  keyboard.stop();
  await Promise.resolve();
  assert.ok(started.every(sound => sound.stopped));
  keyboard.close();
  const guitar = new HarmonyVoices("guitar");
  nextLoadFails = true;
  await assert.rejects(guitar.play([38], 0, play), /simulated load error/);
  await guitar.play([38], 0, play);
  assert.equal(notes.at(-1), 38);
  await guitar.play([45,50,55], 1, pitch => { play(pitch); guitar.close(); });
  assert.deepEqual(notes.slice(4), [38,45]);
  holdRoute = true;
  const abandoned = new HarmonyVoices("guitar");
  const before = started.length;
  const pending = abandoned.play([45], 0, play);
  abandoned.close();
  unlock();
  await pending;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(started.length, before);
  assert.equal(players.size, 0);
  assert.equal(files.size, 0);
  console.log("Polyphonic voices, routing, retry, cancellation and cleanup passed");
})().catch(error => { console.error(error); process.exitCode = 1; });
