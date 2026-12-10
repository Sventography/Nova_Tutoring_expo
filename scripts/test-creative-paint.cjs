// Pure paint and motion-model regressions; no app providers, devices, storage or network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../features/creativeIsland/paint.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
});
assert.equal(output.diagnostics.filter((d) => d.category === ts.DiagnosticCategory.Error).length, 0);
const model = { exports: {} };
new Function("module", "exports", output.outputText)(model, model.exports);
const p = model.exports;
let count = 0;
function test(name, fn) { fn(); count += 1; console.log("PASS " + name); }

test("empty artwork cannot be saved", () => {
  assert.equal(p.hasPaint(p.emptyPainting()), false);
  assert.equal(p.makeArtwork(p.emptyPainting(), "Blank", "empty"), null);
});

test("pointer positions stay on the normalized canvas", () => {
  assert.deepEqual(p.normalizePoint(150, 40, 300, 80), { x: 0.5, y: 0.5 });
  assert.deepEqual(p.normalizePoint(-50, 999, 100, 100), { x: 0, y: 1 });
  assert.deepEqual(p.normalizePoint(NaN, Infinity, 0, 0), { x: 0, y: 0 });
});

test("a tap makes a paint dot; moving creates a bounded non-mutating stroke", () => {
  const blank = p.emptyPainting();
  const first = p.startStroke(blank, { x: 0.2, y: 0.4 }, "#208aa0", 0.018, "stroke");
  assert.equal(blank.strokes.length, 0);
  assert.equal(first.strokes[0].points.length, 1);
  assert.equal(p.hasPaint(first), true);
  assert.equal(p.extendStroke(first, { x: 0.201, y: 0.4 }), first);
  const next = p.extendStroke(first, { x: 0.7, y: 0.8 });
  assert.equal(first.strokes[0].points.length, 1);
  assert.deepEqual(next.strokes[0].points[1], { x: 0.7, y: 0.8 });
  assert.match(p.strokePath(next.strokes[0], 100, 100), /M20.0,40.0 L70.0,80.0/);
});

test("long brush gestures simplify old points and still reach the newest touch", () => {
  let paint = p.startStroke(p.emptyPainting(), { x: 0, y: 0 }, "bad", 99, "long");
  for (let i = 0; i < 2000; i += 1) paint = p.extendStroke(paint, { x: i % 2, y: (i % 31) / 31 });
  assert.ok(paint.strokes[0].points.length <= p.MAX_STROKE_POINTS);
  assert.deepEqual(paint.strokes[0].points.at(-1), { x: 1, y: (1999 % 31) / 31 });
  assert.equal(paint.strokes[0].color, "#183f56");
  assert.equal(paint.strokes[0].width, 0.08);
});

test("stroke and pigment limits cap work rather than growing without bound", () => {
  let paint = p.emptyPainting();
  for (let i = 0; i < 200; i += 1) paint = p.startStroke(paint, { x: 0.5, y: 0.5 }, "#208aa0", 0.01, "s" + i);
  assert.equal(paint.strokes.length, p.MAX_STROKES);
  for (let i = 0; i < 200; i += 1) paint = p.pourPaint(paint, { x: 0.5, y: 0.5 }, "Nebula", "p" + i);
  assert.equal(paint.blobs.length, p.MAX_POUR_BLOBS);
  assert.equal(new Set(paint.blobs.map((blob) => blob.id)).size, p.MAX_POUR_BLOBS);
  assert.equal(p.pourPaint(paint, { x: 0.5, y: 0.5 }, "Nebula", "extra"), paint);
});

test("layered pours create a coloured puddle with deterministic edge blends", () => {
  assert.equal(p.mixHex("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(p.mixHex("#208aa0", "#f6eee0", -1), "#208aa0");
  assert.equal(p.mixHex("#208aa0", "#f6eee0", 2), "#f6eee0");
  const paint = p.pourPaint(p.emptyPainting(), { x: 0.5, y: 0.5 }, "Lagoon", "cup");
  assert.equal(paint.blobs.length, 18);
  assert.ok(new Set(paint.blobs.map((blob) => blob.color)).size >= 5);
  assert.ok(paint.blobs.every((blob) => /^#[0-9a-f]{6}$/i.test(blob.color)));
  assert.ok(!p.blobPath(paint.blobs[0], 520, 450).includes("NaN"));
});

test("tilt flows paint in its direction; thicker paint flows less", () => {
  const initial = p.pourPaint(p.emptyPainting(), { x: 0.5, y: 0.5 }, "Lagoon", "cup");
  let flowing = initial;
  let thick = initial;
  for (let i = 0; i < 80; i += 1) {
    flowing = p.advancePaint(flowing, { x: 1, y: 0.4 }, 0.04, 0.2);
    thick = p.advancePaint(thick, { x: 1, y: 0.4 }, 0.04, 0.9);
  }
  assert.ok(flowing.blobs[0].x > thick.blobs[0].x);
  assert.ok(thick.blobs[0].x > initial.blobs[0].x);
  assert.ok(flowing.blobs[0].y > initial.blobs[0].y);
  assert.ok(flowing.blobs[0].radius > initial.blobs[0].radius);
  assert.equal(initial.blobs[0].vx, 0);
});

test("long frames cannot fling paint away; boundaries and invalid values stay safe", () => {
  const initial = p.pourPaint(p.emptyPainting(), { x: 0.99, y: 0.99 }, "Ember", "edge");
  assert.deepEqual(p.advancePaint(initial, { x: 1, y: 1 }, 200, 0.2), p.advancePaint(initial, { x: 1, y: 1 }, 0.05, 0.2));
  assert.equal(p.advancePaint(initial, { x: 1, y: 1 }, -1, 0.2), initial);
  let next = initial;
  for (let i = 0; i < 500; i += 1) next = p.advancePaint(next, { x: 999, y: -999 }, 0.05, 0.2);
  assert.ok(next.blobs.every((blob) => blob.x >= 0 && blob.x <= 1 && blob.y >= 0 && blob.y <= 1 && Number.isFinite(blob.stretch)));
  const invalid = p.advancePaint(initial, { x: NaN, y: Infinity }, 0.05, 0.5);
  assert.equal(invalid.blobs[0].x, initial.blobs[0].x);
  assert.equal(invalid.blobs[0].y, initial.blobs[0].y);
});

test("phone tilt is relative to calibration and rotates into screen coordinates", () => {
  const baseline = { beta: 40, gamma: 12 };
  assert.deepEqual(p.tiltFromOrientation(40, 12, baseline, 0), { x: 0, y: 0 });
  assert.deepEqual(p.tiltFromOrientation(75, 47, baseline, 0), { x: 1, y: 1 });
  const landscape = p.tiltFromOrientation(75, 12, baseline, 90);
  assert.ok(Math.abs(landscape.x - 1) < 1e-9);
  assert.ok(Math.abs(landscape.y) < 1e-9);
  assert.deepEqual(p.tiltFromOrientation(NaN, 12, baseline, 0), { x: 0, y: 0 });
  assert.ok(Math.abs(p.tiltFromOrientation(-179, 0, { beta: 179, gamma: 0 }, 0).y - 2 / 35) < 1e-9);
});

test("saved snapshots are serializable, finite, independent and do not retain sensor velocity", () => {
  let paint = p.pourPaint(p.emptyPainting(), { x: 0.5, y: 0.5 }, "Lagoon", "cup");
  paint = p.startStroke(paint, { x: 0.2, y: 0.3 }, "#208aa0", 0.02, "stroke");
  paint = p.advancePaint(paint, { x: 0.7, y: 0 }, 0.05, 0.2);
  const art = p.makeArtwork(paint, "  " + "Study ".repeat(30), "art", new Date("2026-12-10T12:00:00Z"));
  assert.ok(art.title.length <= p.MAX_TITLE_LENGTH);
  assert.ok(art.blobs.every((blob) => blob.vx === 0 && blob.vy === 0));
  assert.deepEqual(JSON.parse(JSON.stringify(art)), art);
  art.strokes[0].points[0].x = 0.9;
  assert.equal(paint.strokes[0].points[0].x, 0.2);
  assert.equal(p.makeArtwork(paint, "  ", "art").title, "Untitled study");
});

async function testScreenSafety() {
  const React = require("react");
  const Renderer = require("react-test-renderer");
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const oldRaf = global.requestAnimationFrame;
  const oldCancel = global.cancelAnimationFrame;
  global.requestAnimationFrame = () => 1;
  global.cancelAnimationFrame = () => {};
  const noOp = () => {};
  const screenSource = fs.readFileSync(path.join(__dirname, "../components/creativeIsland/PaintWorkshop.tsx"), "utf8");
  const screenOutput = ts.transpileModule(screenSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const component = { exports: {} };
  const fakeRequire = (name) => {
    if (name === "react-native") return {
      View: "View", Text: "Text", TextInput: "TextInput", Pressable: "Pressable", ScrollView: "ScrollView",
      Platform: { OS: "ios" }, StyleSheet: { create: (value) => value },
      PanResponder: { create: (value) => ({ panHandlers: value }) },
      AppState: { currentState: "active", addEventListener: () => ({ remove: noOp }) },
    };
    if (name === "react-native-svg") return { default: "Svg", Circle: "Circle", ClipPath: "ClipPath", Defs: "Defs", Path: "Path", Rect: "Rect", __esModule: true };
    if (name === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 3, right: 4 }) };
    if (name.endsWith("features/creativeIsland/paint")) return p;
    if (name === "./usePaintTilt") return { usePaintTilt: () => ({ tilt: { x: 0, y: 0 }, status: "manual", message: "Touch tilt", enableMotion: noOp, disableMotion: noOp, setManualTilt: noOp, level: noOp }) };
    return require(name);
  };
  new Function("module", "exports", "require", screenOutput)(component, component.exports, fakeRequire);
  let backCalls = 0;
  let tree;
  const press = async (text) => {
    const button = tree.root.findAllByType("Pressable").find((node) => node.findAllByType("Text").some((label) => label.props.children === text));
    assert.ok(button, "Button exists: " + text);
    await Renderer.act(() => button.props.onPress());
  };
  const textPresent = (text) => tree.root.findAllByType("Text").some((node) => typeof node.props.children === "string" && node.props.children.includes(text));
  const draw = async () => {
    const canvas = tree.root.findByProps({ testID: "paint-canvas" });
    await Renderer.act(() => canvas.props.onPanResponderGrant({ nativeEvent: { locationX: 120, locationY: 90 } }));
    await Renderer.act(() => canvas.props.onPanResponderRelease());
  };
  try {
    await Renderer.act(() => { tree = Renderer.create(React.createElement(component.exports.default, { onBack: () => { backCalls += 1; }, onSave: noOp })); });
    const rootStyle = tree.root.findAllByType("View")[0].props.style;
    assert.deepEqual(rootStyle[1], { paddingTop: 47, paddingBottom: 34, paddingLeft: 3, paddingRight: 4 });
    await press("‹ Island");
    assert.equal(backCalls, 1, "empty canvas can close directly");
    await draw();
    await press("Paint pouring");
    await press("Dry canvas");
    await press("‹ Island");
    assert.equal(backCalls, 1, "drying did not save or discard the drawing");
    assert.ok(textPresent("Leave this unsaved canvas?"));
    await press("Keep painting");
    await press("Brush painting");
    await draw();
    await press("Undo");
    await press("‹ Island");
    assert.equal(backCalls, 1, "undo did not mark the remaining paint as saved");
    await press("Keep painting");
    await press("Clear canvas");
    assert.ok(textPresent("Clear this canvas?"));
    assert.ok(!textPresent("Your canvas is waiting"), "clear asks before removing paint");
    await press("Clear this canvas");
    assert.ok(textPresent("Your canvas is waiting"));
    await press("‹ Island");
    assert.equal(backCalls, 1, "back also protects paint still recoverable through Undo");
    await press("Leave canvas");
    assert.equal(backCalls, 2, "explicit discard can close the studio");
    count += 1;
    console.log("PASS native safe areas and unsaved drawing guards after dry, undo and clear");
  } finally {
    if (tree) await Renderer.act(() => tree.unmount());
    global.requestAnimationFrame = oldRaf;
    global.cancelAnimationFrame = oldCancel;
  }
}

testScreenSafety().then(() => console.log(`${count} creative paint regressions passed`)).catch((error) => { console.error(error); process.exitCode = 1; });
