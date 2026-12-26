"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { act, create } = require("react-test-renderer");
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, "../features/nightStudio");
const disk = new Map();
let fail = false;
const storage = {
  getItem: async (key) => disk.get(key) ?? null,
  setItem: async (key, value) => {
    if (fail) throw Error("offline storage unavailable");
    disk.set(key, value);
  },
  removeItem: async (key) => {
    disk.delete(key);
  },
};
const native = {
  Platform: { OS: "web", select: (options) => options.web ?? options.default },
  StyleSheet: { create: (o) => o, absoluteFill: {}, absoluteFillObject: {}, hairlineWidth: 1 },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  View: "View",
  Text: "Text",
  Image: "Image",
  Pressable: "Pressable",
  TextInput: "TextInput",
  ScrollView: "ScrollView",
};
let stopped = 0;
const mocks = {
  "react-native": native,
  "react-native-svg": {
    __esModule: true,
    default: "Svg",
    Path: "Path",
    Rect: "Rect",
    Text: "SvgText",
    Circle: "Circle",
    Ellipse: "Ellipse",
    G: "G",
    Line: "Line",
    Polyline: "Polyline",
  },
  "expo-linear-gradient": { LinearGradient: "Gradient" },
  "expo-image-picker": {},
  "expo-speech": { stop: async () => {} },
  "@react-native-async-storage/async-storage": storage,
  "../../../singingCoach/micCapture": {
    startMicSession: async () => ({
      stop: async () => {
        stopped++;
      },
    }),
  },
  "../../../lightingLab/Portrait": "Portrait",
  "../../../../app/context/UserContext": { useUser: () => ({ session: null }) },
  "../../../../app/_lib/journalModel": {},
  "../../../../app/_lib/journalStorage": {},
};
const modules = new Map();
function load(name, base = root) {
  if (name in mocks) return mocks[name];
  if (name === "react" || name === "react/jsx-runtime") return require(name);
  if (name.endsWith(".jpg")) return 1;
  const file = [".ts", ".tsx", ""].map((ext) => path.resolve(base, name + ext)).find((p) => fs.existsSync(p));
  assert.ok(file, "Unexpected import " + name);
  if (modules.has(file)) return modules.get(file);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const api = {};
  modules.set(file, api);
  new Function("exports", "require", code)(api, (dep) => load(dep, path.dirname(file)));
  return api;
}
const { labIds, labKey, openLab, clearLabs } = load("labStore");
const { LabContext } = load("LabContext");
const { optionOrder, answerOnce, freshAttempt } = load("v2/review");
const { LessonFlowShell } = load("v2/LessonFlowShell");
const { labs } = load("labs");
const music = load("studios/music/musicLessons");
const arts = load("studios/visualArts/visualArtsLessons");
const science = load("studios/codingScience/codingScienceLessons");
const suites = {
  guitar: ["music/GuitarUkulele", music.GUITAR_LESSONS],
  piano: ["music/Piano", music.PIANO_LESSONS],
  painting: ["visualArts/PaintingDrawing", arts.PAINTING_LESSONS],
  astronomy: ["codingScience/Astronomy", science.ASTRONOMY_LESSONS],
  film: ["visualArts/Cinematography", arts.CINEMA_LESSONS],
  writing: ["visualArts/Screenwriting", arts.WRITING_LESSONS],
  singing: ["music/LearnToSing", music.LEARN_TO_SING_LESSONS],
  anatomy: ["codingScience/AnatomyBiology", science.ANATOMY_LESSONS],
  coding: ["codingScience/CodingLab", science.CODING_LAB_LESSONS],
};
function flatten(node) {
  if (typeof node === "string" || typeof node === "number") return String(node);
  return (node.children ?? []).map(flatten).join("");
}
async function walkthrough() {
  assert.deepEqual(
    labs
      .filter((l) => l.enabled)
      .map((l) => l.id)
      .sort(),
    [...labIds].sort(),
  );
  const ids = new Set();
  let lessonCount = 0;
  for (const id of labIds) {
    const [filename, lessons] = suites[id];
    const Screen = load("studios/" + filename + "Studio").default;
    assert.equal(lessons.length, labs.find((l) => l.id === id).lessons);
    const db = await openLab("tester", id);
    let tree;
    await act(async () => {
      tree = create(React.createElement(LabContext.Provider, { value: db }, React.createElement(Screen)));
    });
    const button = (label) => {
      const hit = tree.root.findAllByType("Pressable").find((el) => flatten(el) === label);
      assert.ok(hit, id + " missing " + label);
      return hit.props.onPress;
    };
    const tap = (label) =>
      act(async () => {
        await button(label)();
      });
    for (const lesson of lessons) {
      lessonCount++;
      assert.equal(tree.root.findByType(LessonFlowShell).props.title, lesson.title);
      await tap("Start Practice →");
      assert.ok(tree.root.findByProps({ testID: "night-studio-beat-practice" }));
      if (id === "singing" && lesson.id === "live-pitch") await tap("Start Mic");
      if (id === "writing" && lesson.id === "page") {
        const input = tree.root.findByProps({ accessibilityLabel: "Screenplay draft" });
        await act(async () => input.props.onChangeText("INT. STUDIO - DAY"));
        await tap("Keep a revision");
        await tap("New project");
        assert.equal(tree.root.findByProps({ accessibilityLabel: "Screenplay draft" }).props.value, "");
        await tap("Station lights");
        assert.equal(
          tree.root.findByProps({ accessibilityLabel: "Screenplay draft" }).props.value,
          "INT. STUDIO - DAY",
        );
        assert.deepEqual(db.read("versions.0"), ["INT. STUDIO - DAY"]);
      }
      await tap("Review What You've Learned →");
      if (id === "singing" && lesson.id === "live-pitch") assert.equal(stopped, 1);
      assert.equal(typeof db.read(lesson.reviewQuestions[0].id + ".review").seed, "number");
      for (const question of lesson.reviewQuestions) {
        assert(!ids.has(question.id));
        ids.add(question.id);
        const order = optionOrder(question, 123);
        assert.deepEqual(optionOrder(question, 123), order);
        assert.deepEqual(
          [...order].sort(),
          question.options.map((_, i) => i),
        );
        const right = button(question.options[question.correctIndex]);
        const wrong = button(question.options[(question.correctIndex + 1) % question.options.length]);
        await act(async () => {
          right();
          wrong();
        });
        const saved = db.read(lesson.reviewQuestions[0].id + ".review");
        assert.equal(saved.answers[question.id], question.correctIndex);
      }
      if (lesson !== lessons.at(-1)) await tap("Next Lesson");
      else await tap("Replay Lesson");
    }
    await act(async () => tree.unmount());
    assert.equal(await db.flush(), true);
    const reopened = await openLab("tester", id);
    assert.equal(reopened.read("lessonId"), lessons.at(-1).id);
    if (id === "writing") assert.equal(reopened.read("draft.0"), "INT. STUDIO - DAY");
    assert.equal(
      reopened.read(lessons.at(-1).reviewQuestions[0].id + ".best"),
      lessons.at(-1).reviewQuestions.length,
    );
    console.log("PASS", id, lessons.length, "lessons with restart");
  }
  assert.equal(lessonCount, 31);
  assert.equal(ids.size, 94);
  const current = answerOnce(freshAttempt(), "first", 0);
  assert.equal(answerOnce(current, "first", 1), current);
}
async function saving() {
  const a = await openLab("A", "writing");
  const b = await openLab("B", "writing");
  const guest = await openLab(null, "writing");
  a.put("draft", "first");
  const saving = a.flush();
  a.put("draft", "second");
  await saving;
  assert.equal((await openLab("A", "writing")).read("draft"), "second");
  assert.equal(b.read("draft"), undefined);
  assert.equal(guest.read("draft"), undefined);
  b.put("draft", "B's text");
  fail = true;
  assert.equal(await b.flush(), false);
  assert.equal(b.status(), "retry");
  fail = false;
  assert.equal(await b.flush(), true);
  const stale = await openLab("B", "writing");
  b.put("draft", "new");
  await b.flush();
  stale.put("draft", "old");
  assert.equal(await stale.flush(), false);
  stale.discardUnsaved();
  assert.equal(await stale.flush(), true);
  fail = true;
  assert.equal(await b.reset(), false);
  assert.equal(b.read("draft"), "new");
  fail = false;
  assert.equal(await b.flush(), true);
  await clearLabs("A");
  a.put("draft", "late");
  assert.equal(await a.flush(), false);
  assert(!disk.has(labKey("A", "writing")));
  assert.equal((await openLab("B", "writing")).read("draft"), "new");
  disk.set(labKey("A", "coding"), "{");
  await assert.rejects(openLab("A", "coding"));
  assert.equal(disk.get(labKey("A", "coding")), "{");
}
async function engines() {
  const piano = load("studios/music/pianoEngine");
  for (const clef of ["bass", "treble"])
    for (const shift of [-1, 0, 1]) {
      const { low, high } = piano.keyboardRange(clef, shift);
      assert(piano.sightReadingPool(clef).every((n) => piano.pianoKeys(low, high).includes(n)));
    }
  assert(!piano.staffPosition(62, "treble").ledger);
  assert(piano.staffPosition(60, "treble").ledger);
  const guitar = load("studios/music/fretboardEngine");
  for (const shape of guitar.ALL_CHORDS) {
    const taps = guitar.requiredChordTaps(shape);
    assert(guitar.validateChordShape(shape, taps));
    assert(!guitar.validateChordShape(shape, [...taps, { stringIndex: 0, fret: 12 }]));
  }
  const astro = load("studios/codingScience/astronomyEngine");
  assert.notEqual(astro.moonPath(0.5, true), astro.moonPath(0.5, false));
  assert.equal(astro.lunarIllumination(0), 0);
  const body = load("studios/codingScience/anatomyEngine");
  const state = body.emptyLeitner();
  const card = body.dueCards(state, 100)[0];
  const next = body.gradeRecall(state, card.id, card.answer, 100).state;
  assert(!body.dueCards(next, 101).includes(card));
  assert(body.dueCards(next, 86400100).includes(card));
  const code = load("studios/codingScience/codingLabEngine");
  for (const lang of code.CODING_LANGUAGES) {
    const result = code.runCode(lang, code.starterProgram(lang));
    assert(result.ok, lang + JSON.stringify(result));
  }
  const run = (source) => code.runCode("python", source);
  assert.equal(run("print(False and (1 / 0))").output, "False");
  assert.equal(run("print(True or missing)").output, "True");
  assert.equal(run("print(True and 7)").output, "7");
  assert.equal(run("print(len(range(3, 8)))").output, "5");
  assert.equal(code.runCode("javascript", "console.log(false || 7);").output, "7");
  for (const source of [
    "print(range(1.5))",
    "print(range(2000))",
    "print(range())",
    "for i in range(2000):\n    print(i)",
    "while True:\n    print(1)",
    "print(1 / 0)",
    "x".repeat(5000),
  ])
    assert(!run(source).ok, source.slice(0, 40));
  let checks = 0;
  assert.equal(await code.runPractice("python", "for i in range(300):\n    print(i)", () => ++checks === 2), null);
  assert.equal((await code.runPractice("python", "print(2 + 3)", () => false)).output, "5");
  const mic = load("../singingCoach/iosFlushedMic");
  let removed = 0,
    unloaded = 0;
  const session = await mic.startIosFlushedSession({
    prepareRecorder: async () => ({
      getURI: () => "test.wav",
      stopAndUnloadAsync: async () => {
        unloaded++;
      },
    }),
    deleteFile: async () => {
      removed++;
    },
    restorePlayback: async () => {},
    segmentMs: 2,
  });
  await Promise.all([session.stop(), session.stop()]);
  assert.equal(unloaded, 1);
  assert.equal(removed, 1);
}
(async () => {
  await engines();
  await saving();
  await walkthrough();
  console.log("PASS nine studios, 31 lessons, 94 questions, local storage, mic cleanup and execution limits");
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
