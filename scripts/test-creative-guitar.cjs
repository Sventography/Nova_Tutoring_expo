const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relativePath, resolver = require, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } });
  const module = { exports: {} };
  new Function("module", "exports", "require", ...Object.keys(globals), compiled.outputText)(module, module.exports, resolver, ...Object.values(globals));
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

const surface = { width: 300, height: 288 };
const point = (y, atMs = 0, x = 150) => ({ x, y, atMs });
const strings = (crossings) => crossings.map((crossing) => crossing.stringIndex);
const down = guitar.guitarCrossedStrings(point(0), point(288, 24), surface);
assert.deepEqual(strings(down), [0, 1, 2, 3, 4, 5], "A single fast pointer jump crosses all six real strings");
assert.deepEqual(down.map((crossing) => crossing.atMs), [2, 6, 10, 14, 18, 22]);
assert.ok(down.every((crossing) => crossing.direction === "down"));
const up = guitar.guitarCrossedStrings(point(288, 24), point(0, 48), surface);
assert.deepEqual(strings(up), [5, 4, 3, 2, 1, 0], "The return stroke can strike every string again");
assert.ok(up.every((crossing) => crossing.direction === "up"));
assert.deepEqual(strings(guitar.guitarCrossedStrings(point(0), point(24, 1), surface)), [0]);
assert.deepEqual(strings(guitar.guitarCrossedStrings(point(24, 1), point(72, 2), surface)), [1], "An exact-boundary sample does not double-strike");
assert.deepEqual(strings(guitar.guitarCrossedStrings(point(20), point(28, 1), surface)), [0]);
assert.deepEqual(strings(guitar.guitarCrossedStrings(point(28, 1), point(20, 2), surface)), [0], "Short reversal across one string retriggers it");
assert.deepEqual(guitar.guitarCrossedStrings(point(25), point(25, 5, 200), surface), [], "Horizontal motion is silent");
assert.deepEqual(guitar.guitarCrossedStrings(point(0, 0, -20), point(288, 24, -20), surface), [], "Outside pad boundaries does not clamp to a phantom string");
assert.deepEqual(strings(guitar.guitarCrossedStrings(point(-48), point(336, 32), surface)), [0, 1, 2, 3, 4, 5], "Entering and leaving vertically only plays actual intersections");
assert.deepEqual(strings(guitar.guitarCrossedStrings(point(0, 0, 150), point(288, 24, -30), surface)), [0, 1, 2, 3, 4], "Diagonal exit ignores strings crossed outside horizontal bounds");
for (const value of [point(NaN), point(24, Infinity), point(24, 0, -1), point(24, 0, 301), point(-1), point(289)]) {
  assert.equal(guitar.guitarStringAt(value, surface), null);
}
assert.equal(guitar.guitarStringAt(point(0), surface), 0);
assert.equal(guitar.guitarStringAt(point(288), surface), 5);
assert.equal(guitar.guitarStringAt(point(72), surface), 1);
assert.deepEqual(guitar.guitarCrossedStrings(point(NaN), point(288, 1), surface), []);
assert.deepEqual(guitar.guitarCrossedStrings(point(0), point(288, 1), { width: 0, height: 288 }), []);

const downNotes = guitar.guitarCrossingStrikes(down, guitar.OPEN_SHAPE);
assert.deepEqual(downNotes.map((note) => note.delayMs), [0, 4, 8, 12, 16, 20], "Coalesced notes preserve finger speed and crossing order");
const slower = guitar.guitarCrossingStrikes(guitar.guitarCrossedStrings(point(0), point(288, 48), surface), guitar.OPEN_SHAPE);
assert.equal(slower[5].delayMs, downNotes[5].delayMs * 2, "Slower stroke doubles the spacing");
const delayed = guitar.guitarCrossingStrikes(guitar.guitarCrossedStrings(point(0), point(288, 1000), surface), guitar.OPEN_SHAPE);
assert.equal(delayed[5].delayMs, 48, "A late event cannot leave a long tail of pending strikes");
const noClock = guitar.guitarCrossingStrikes(guitar.guitarCrossedStrings(point(0), point(288), surface), guitar.OPEN_SHAPE);
assert.deepEqual(noClock.map((note) => note.delayMs), [0, 2, 4, 6, 8, 10]);
const muted = [-1, 0, 2, -1, 1, 0];
assert.deepEqual(guitar.guitarCrossingStrikes(down, muted), [
  { stringIndex: 1, fret: 0, delayMs: 4 }, { stringIndex: 2, fret: 2, delayMs: 8 },
  { stringIndex: 4, fret: 1, delayMs: 16 }, { stringIndex: 5, fret: 0, delayMs: 20 },
], "Selected frets and physical gaps are retained while muted strings stay silent");
assert.deepEqual(guitar.guitarCrossingStrikes(down, Array(6).fill(-1)), []);
assert.deepEqual(guitar.guitarButtonStrikes(muted, "up").map((note) => [note.stringIndex, note.delayMs]), [[5, 0], [4, 38], [2, 114], [1, 152]]);

function fakeClock() {
  let time = 0;
  let sequence = 0;
  const pending = new Map();
  const clock = {
    now: () => time,
    set: (callback, delay) => { const id = ++sequence; pending.set(id, { callback, due: time + delay }); return id; },
    clear: (id) => pending.delete(id),
    advance: (duration) => {
      const end = time + duration;
      for (;;) {
        const next = [...pending.entries()].sort((a, b) => a[1].due - b[1].due || a[0] - b[0])[0];
        if (!next || next[1].due > end) break;
        time = next[1].due;
        pending.delete(next[0]);
        next[1].callback();
      }
      time = end;
    },
    get pending() { return pending; },
  };
  return clock;
}

const clock = fakeClock();
const heard = [];
const scheduler = guitar.createGuitarStrumScheduler((note) => heard.push([note.stringIndex, clock.now()]), clock);
scheduler.enqueue(downNotes);
assert.deepEqual(heard, [[0, 0]], "The first string responds immediately to the user's finger");
clock.advance(7);
assert.deepEqual(heard, [[0, 0], [1, 4]]);
clock.advance(13);
assert.deepEqual(heard, [[0, 0], [1, 4], [2, 8], [3, 12], [4, 16], [5, 20]]);
assert.equal(scheduler.pendingCount, 0);
assert.equal(clock.pending.size, 0, "Normal release leaves no timers after the finite strum finishes");
scheduler.enqueue(guitar.guitarCrossingStrikes(up, guitar.OPEN_SHAPE));
clock.advance(4);
const escapedCallback = [...clock.pending.values()][0].callback;
scheduler.cancel();
const countBeforeCancel = heard.length;
escapedCallback();
clock.advance(1000);
assert.equal(heard.length, countBeforeCancel, "Even an already-dispatched callback is invalidated by cancellation");
assert.equal(scheduler.pendingCount, 0);
assert.equal(clock.pending.size, 0);
scheduler.enqueue([{ stringIndex: 2, fret: 2, delayMs: 0 }]);
assert.equal(heard.at(-1)[0], 2, "Playing works immediately after cancellation");
assert.throws(() => scheduler.enqueue([{ delayMs: NaN }]), RangeError);
assert.throws(() => scheduler.enqueue([{ delayMs: 5 }, { delayMs: 1 }]), RangeError);

const adjacentClock = fakeClock();
const adjacent = [];
const adjacentQueue = guitar.createGuitarStrumScheduler((note) => adjacent.push(note.stringIndex), adjacentClock);
adjacentQueue.enqueue(downNotes);
adjacentClock.advance(5);
adjacentQueue.enqueue(guitar.guitarCrossingStrikes(up, guitar.OPEN_SHAPE));
adjacentClock.advance(100);
assert.deepEqual(adjacent, [0, 1, 2, 3, 4, 5, 5, 4, 3, 2, 1, 0], "A quick reverse preserves both strokes in temporal order");
assert.equal(adjacentQueue.pendingCount, 0);

async function audioLifecycle() {
  const React = require("react");
  const Renderer = require("react-test-renderer");
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const audioClock = fakeClock();
  const starts = [];
  const sources = [];
  const listeners = new Set();
  let audio;
  class FakeAudioContext {
    constructor() { this.state = "suspended"; this.destination = {}; audio = this; }
    async resume() { this.state = "running"; }
    async suspend() { this.state = "suspended"; }
    async close() { this.state = "closed"; }
    async decodeAudioData() { return {}; }
    createGain() { return { gain: {}, connect() {}, disconnect() {} }; }
    createBufferSource() {
      const source = { playbackRate: {}, stopped: false, connect() {}, disconnect() {}, start() { starts.push({ rate: source.playbackRate.value, at: audioClock.now() }); }, stop() { source.stopped = true; source.onended?.(); } };
      sources.push(source);
      return source;
    }
  }
  const prior = global.AudioContext;
  global.AudioContext = FakeAudioContext;
  const hook = load("components/creativeIsland/usePrototypeGuitarAudio.ts", (name) => {
    if (name === "react-native") return { Platform: { OS: "web" }, AppState: { currentState: "active", addEventListener: (_, callback) => { listeners.add(callback); return { remove: () => listeners.delete(callback) }; } } };
    if (name === "expo-av") return {};
    if (name === "expo-file-system/legacy") return {};
    if (name.endsWith("app/_lib/guitarTone")) return { synthesizeString: () => new Uint8Array(4), bytesToBase64: () => "" };
    if (name.endsWith("features/creativeIsland/guitar")) return { ...guitar, createGuitarStrumScheduler: (play) => guitar.createGuitarStrumScheduler(play, audioClock) };
    return require(name);
  });
  let api;
  let tree;
  function Probe() { api = hook.usePrototypeGuitarAudio(); return null; }
  try {
    await Renderer.act(() => { tree = Renderer.create(React.createElement(Probe)); });
    await Renderer.act(async () => { assert.equal(await api.enable(), true); });
    assert.equal(api.status, "ready");
    await Renderer.act(async () => { api.playStroke("drop-d", guitar.guitarButtonStrikes(guitar.OPEN_SHAPE, "down")); });
    assert.equal(starts.length, 1);
    assert.ok(Math.abs(starts[0].rate - 2 ** (-2 / 12)) < 1e-12, "Queued audio uses the selected tuning's actual rate");
    await Renderer.act(async () => { audioClock.advance(37); });
    assert.equal(starts.length, 1);
    await Renderer.act(async () => { audioClock.advance(1); });
    assert.equal(starts.length, 2);
    assert.equal(starts[1].at - starts[0].at, 38);
    await Renderer.act(async () => { api.damp(); audioClock.advance(500); });
    assert.equal(starts.length, 2, "Damping stops pending audio, not just the visible gesture");
    assert.ok(sources.every((source) => source.stopped));
    await Renderer.act(async () => { api.playStroke("standard", guitar.guitarButtonStrikes(guitar.OPEN_SHAPE, "up")); });
    const beforeBackground = starts.length;
    await Renderer.act(async () => { for (const listener of listeners) listener("background"); audioClock.advance(500); });
    assert.equal(starts.length, beforeBackground);
    assert.equal(audio.state, "suspended");
    assert.equal(await api.pluck("standard", 0, 0), false);
    await Renderer.act(async () => { for (const listener of listeners) listener("active"); await api.enable(); api.playStroke("standard", guitar.guitarButtonStrikes(guitar.OPEN_SHAPE, "down")); });
    const beforeUnmount = starts.length;
    await Renderer.act(() => tree.unmount());
    tree = null;
    audioClock.advance(500);
    assert.equal(starts.length, beforeUnmount);
    assert.equal(audio.state, "closed");
    assert.equal(audioClock.pending.size, 0);
    assert.equal(listeners.size, 0);
    delete global.AudioContext;
    await Renderer.act(() => { tree = Renderer.create(React.createElement(Probe)); });
    await Renderer.act(async () => { assert.equal(await api.enable(), false); });
    assert.equal(api.status, "error");
    assert.match(api.error, /does not support instrument audio/);
  } finally {
    if (tree) await Renderer.act(() => tree.unmount());
    if (prior === undefined) delete global.AudioContext; else global.AudioContext = prior;
  }
}

async function instrumentInteraction() {
  const React = require("react");
  const Renderer = require("react-test-renderer");
  const screenClock = fakeClock();
  const events = [];
  const listeners = new Set();
  let damped = 0;
  const instrument = { status: "ready", error: "", enable: async () => true,
    pluck: async (tuning, stringIndex, fret) => { events.push({ tuning, stringIndex, fret }); return true; },
    playStroke: (tuning, notes, callback) => { for (const note of notes) { events.push({ tuning, ...note }); callback(note.stringIndex, note.fret, true); } },
    damp: () => { damped++; }, cancelPending() {},
  };
  const component = load("components/creativeIsland/GuitarWorkshop.tsx", (name) => {
    if (name === "react-native") return { View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView", StyleSheet: { create: (value) => value }, Platform: { OS: "ios" }, PanResponder: { create: (value) => ({ panHandlers: value }) }, AppState: { addEventListener: (_, callback) => { listeners.add(callback); return { remove: () => listeners.delete(callback) }; } } };
    if (name === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 47, bottom: 34 }) };
    if (name.endsWith("features/creativeIsland/guitar")) return guitar;
    if (name === "./usePrototypeGuitarAudio") return { usePrototypeGuitarAudio: () => instrument };
    return require(name);
  }, { setTimeout: screenClock.set, clearTimeout: screenClock.clear, performance: { now: screenClock.now } });
  let tree;
  let saves = 0;
  let resolveSave;
  const milestone = async () => { saves++; if (saves === 1) throw new Error("Collection is full"); await new Promise((resolve) => { resolveSave = resolve; }); };
  const pad = () => tree.root.findByProps({ testID: "creative-guitar-strum-pad" });
  const checkpoint = () => tree.root.findByProps({ testID: "creative-guitar-checkpoint" });
  const gesture = (y, x = 150) => ({ nativeEvent: { locationX: x, locationY: y, pageX: 100 + x, pageY: 400 + y, touches: [{}] } });
  const button = (label) => tree.root.findByProps({ accessibilityLabel: label });
  try {
    await Renderer.act(() => { tree = Renderer.create(React.createElement(component.default, { onBack() {}, onMilestone: milestone })); });
    await Renderer.act(() => { pad().props.onLayout({ nativeEvent: { layout: surface } }); button("Select Em chord").props.onPress(); });
    await Renderer.act(async () => pad().props.onPanResponderGrant(gesture(10)));
    assert.equal(tree.root.findAllByType("ScrollView")[0].props.scrollEnabled, false);
    await Renderer.act(async () => { screenClock.advance(24); const move = gesture(288); move.nativeEvent.locationY = 0; pad().props.onPanResponderMove(move); });
    assert.deepEqual(events.map((event) => event.stringIndex), [0, 1, 2, 3, 4, 5], "Tapping the first row then sweeping does not double-strike its center");
    assert.deepEqual(events.map((event) => event.fret), [0, 2, 2, 0, 0, 0], "Finger strokes play the selected chord frets");
    await Renderer.act(async () => { screenClock.advance(24); pad().props.onPanResponderMove(gesture(0)); });
    assert.deepEqual(events.slice(6).map((event) => event.stringIndex), [5, 4, 3, 2, 1, 0]);
    await Renderer.act(() => pad().props.onPanResponderRelease());
    assert.equal(tree.root.findAllByType("ScrollView")[0].props.scrollEnabled, true);
    const beforeReleaseOnly = events.length;
    await Renderer.act(async () => pad().props.onPanResponderGrant(gesture(10)));
    await Renderer.act(async () => {
      screenClock.advance(24);
      const release = gesture(10);
      release.nativeEvent.touches = [];
      release.nativeEvent.changedTouches = [{ pageX: 250, pageY: 688 }];
      pad().props.onPanResponderRelease(release);
    });
    assert.deepEqual(events.slice(beforeReleaseOnly).map((event) => event.stringIndex), [0, 1, 2, 3, 4, 5], "The final touch-up sample completes a fast swipe even without an intermediate move event");
    assert.equal(tree.root.findAllByType("ScrollView")[0].props.scrollEnabled, true);
    assert.equal(checkpoint().props.disabled, false);
    await Renderer.act(async () => checkpoint().props.onPress());
    assert.equal(saves, 1);
    assert.equal(checkpoint().props.disabled, false, "A rejected collection write remains retryable");
    assert.ok(tree.root.findAllByType("Text").some((node) => node.props.children === "Collection is full"));
    await Renderer.act(() => { checkpoint().props.onPress(); checkpoint().props.onPress(); });
    assert.equal(saves, 2, "Repeated taps cannot duplicate an unresolved write");
    assert.equal(checkpoint().props.disabled, true);
    await Renderer.act(async () => resolveSave());
    assert.ok(tree.root.findAllByType("Text").some((node) => node.props.children === "Practice checkpoint kept"));
    const beforeMute = events.length;
    await Renderer.act(() => button("Select C chord").props.onPress());
    await Renderer.act(async () => pad().props.onPanResponderGrant(gesture(10)));
    await Renderer.act(async () => { screenClock.advance(24); pad().props.onPanResponderMove(gesture(288)); });
    assert.deepEqual(events.slice(beforeMute).map((event) => event.stringIndex), [1, 2, 3, 4, 5]);
    const beforeCancel = damped;
    await Renderer.act(() => pad().props.onPanResponderTerminate());
    assert.ok(damped > beforeCancel);
    assert.equal(tree.root.findAllByType("ScrollView")[0].props.scrollEnabled, true);
    const beforeOldPointer = events.length;
    await Renderer.act(() => pad().props.onPanResponderMove(gesture(0)));
    assert.equal(events.length, beforeOldPointer, "Cancelled gestures cannot keep playing from stale pointer moves");
    await Renderer.act(async () => pad().props.onPanResponderGrant(gesture(100)));
    await Renderer.act(() => { for (const listener of listeners) listener("background"); });
    assert.equal(tree.root.findAllByType("ScrollView")[0].props.scrollEnabled, true);
    assert.equal(screenClock.pending.size, 0, "Background also clears all visual pulse timers");
  } finally {
    if (tree) await Renderer.act(() => tree.unmount());
    assert.equal(listeners.size, 0);
    assert.equal(screenClock.pending.size, 0);
  }
}

audioLifecycle().then(instrumentInteraction).then(() => {
  console.log("Creative guitar: 468 pitches, chord voicings, real crossing geometry, reversal/bounds/mutes, speed timing, cancellable audio, scroll release and checkpoint retry passed.");
}).catch((error) => { console.error(error); process.exitCode = 1; });
