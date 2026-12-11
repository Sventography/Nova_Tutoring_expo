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
  assert.equal(next.strokes[0].points[1].x, 0.7);
  assert.equal(next.strokes[0].points[1].y, 0.8);
  assert.ok(next.strokes[0].points[1].pressure >= 0.15);
  assert.match(p.strokePath(next.strokes[0], 100, 100), /M20.0,40.0 L70.0,80.0/);
});

test("long brush gestures simplify old points and still reach the newest touch", () => {
  let paint = p.startStroke(p.emptyPainting(), { x: 0, y: 0 }, "bad", 99, "long");
  for (let i = 0; i < 2000; i += 1) paint = p.extendStroke(paint, { x: i % 2, y: (i % 31) / 31 });
  assert.ok(paint.strokes[0].points.length <= p.MAX_STROKE_POINTS);
  assert.equal(paint.strokes[0].points.at(-1).x, 1);
  assert.equal(paint.strokes[0].points.at(-1).y, (1999 % 31) / 31);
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
  assert.equal(paint.blobs.length, p.PAINT_PALETTES.Lagoon.length * 2);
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
  const level = p.advancePaint(initial, { x: 0, y: 0 }, 0.05, 0.5);
  assert.deepEqual(invalid, level);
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

test("canvas base and each pour colour are explicitly chosen and preserved", () => {
  const blank = p.setCanvasBase(p.emptyPainting(), "#142735");
  assert.equal(blank.background, "#142735");
  assert.equal(p.setCanvasBase(blank, "url(javascript:bad)"), blank);
  assert.equal(p.pourPaint(blank, { x: 0.5, y: 0.5 }, [], "empty-cup"), blank);
  const paint = p.pourPaint(blank, { x: 0.5, y: 0.5 }, ["#208aa0", "#e2bd76", "bad"], "chosen");
  assert.deepEqual(paint.blobs.map((blob) => blob.color), ["#208aa0", "#208aa0", "#e2bd76", "#e2bd76"]);
  const art = p.makeArtwork(paint, "Chosen colours", "chosen-art");
  assert.equal(art.background, "#142735");
  assert.ok(art.blobs.every((blob) => blob.deposits.length > 0));
});

test("brush width responds to pressure and velocity with tapered textured geometry", () => {
  const start = p.startStroke(p.emptyPainting(), { x: 0.2, y: 0.3, time: 0 }, "#208aa0", 0.04, "brush");
  const slow = p.extendStroke(start, { x: 0.24, y: 0.33, time: 120 });
  const fast = p.extendStroke(start, { x: 0.24, y: 0.33, time: 8 });
  assert.ok(slow.strokes[0].points[1].pressure > fast.strokes[0].points[1].pressure);
  let paint = slow;
  for (let i = 0; i < 12; i += 1) paint = p.extendStroke(paint, { x: 0.25 + i * 0.04, y: 0.35 + Math.sin(i / 2) * 0.08, time: 160 + i * 30 });
  const layers = p.brushLayers(paint.strokes[0], 520, 450);
  assert.equal(layers.length, 8);
  assert.ok(layers[0].d.includes(" Q"), "brush body is a variable-width smooth outline");
  assert.equal(layers[0].fill, "#208aa0");
  assert.ok(layers.slice(1).every((layer) => layer.stroke && layer.strokeWidth > 0 && layer.opacity < 0.5));
  assert.ok(new Set(layers.slice(1).map((layer) => layer.d)).size > 4, "bristle tracks occupy different parts of the brush");
  const art = p.makeArtwork(paint, "Brushwork", "brush-art");
  assert.ok(art.strokes[0].points.every((point) => point.time === undefined));
  assert.deepEqual(p.brushLayers(art.strokes[0], 520, 450), layers, "saved pressure preserves the actual drawn texture");
});

function coverage(paint) {
  let covered = 0;
  const deposits = paint.blobs.flatMap((blob) => blob.deposits || [blob]);
  for (let y = 0; y < 100; y += 1) for (let x = 0; x < 100; x += 1) {
    if (deposits.some((deposit) => Math.hypot(x / 100 - deposit.x, y / 100 - deposit.y) < deposit.radius)) covered += 1;
  }
  return covered;
}

test("two seconds of flowing right tilt leave a broad bounded ribbon", () => {
  function visibleBounds(paint) {
    const points = p.paintLayers(paint, 520, 450).flatMap((layer) => Array.from(layer.d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g), (match) => [Number(match[1]) / 520, Number(match[2]) / 450]));
    const minX = Math.max(0, Math.min(...points.map((point) => point[0])));
    const maxX = Math.min(1, Math.max(...points.map((point) => point[0])));
    const minY = Math.max(0, Math.min(...points.map((point) => point[1])));
    const maxY = Math.min(1, Math.max(...points.map((point) => point[1])));
    return { minX, maxX, width: maxX - minX, height: maxY - minY };
  }
  const initial = p.pourPaint(p.emptyPainting(), { x: 0.5, y: 0.5 }, ["#208aa0"], "ribbon");
  let paint = initial;
  for (let i = 0; i < 50; i += 1) paint = p.advancePaint(paint, { x: 0.85, y: 0 }, 0.04, 0.2);
  const before = visibleBounds(initial);
  const after = visibleBounds(paint);
  assert.ok(after.width > before.width * 4 && after.width > 0.5, "a short manual tilt makes a visibly long ribbon");
  assert.ok(after.width < 0.7 && after.height < 0.25 && coverage(paint) < 1500, "flow does not coat the whole canvas");
  assert.ok(after.maxX > before.maxX + 0.3, "the wet edge travels a meaningful distance");
  assert.deepEqual(paint.blobs.map((blob) => blob.deposits[0]), initial.blobs.map((blob) => blob.deposits[0]));
  assert.ok(paint.blobs.every((blob) => blob.deposits.length <= p.MAX_POUR_DEPOSITS));
  assert.equal(p.paintLayers(paint).length, 4, "fixed deposits stay combined into existing paths");
});

test("pour coverage grows, old pigment stays after a reversal, and wet fronts settle", () => {
  const initial = p.pourPaint(p.emptyPainting(), { x: 0.3, y: 0.5 }, ["#208aa0", "#e2bd76"], "flow");
  let paint = initial;
  for (let i = 0; i < 80; i += 1) paint = p.advancePaint(paint, { x: 1, y: 0.2 }, 0.05, 0.2);
  assert.ok(coverage(paint) > coverage(initial) * 1.7, "flow expands the painted footprint");
  const previousDeposits = paint.blobs.map((blob) => JSON.parse(JSON.stringify(blob.deposits)));
  assert.ok(paint.blobs.every((blob) => blob.wetness < 0.5), "only a shrinking wet fraction remains after the initial flow");
  for (let i = 0; i < 50; i += 1) paint = p.advancePaint(paint, { x: -1, y: 0 }, 0.05, 0.2);
  previousDeposits.forEach((deposits, index) => assert.deepEqual(paint.blobs[index].deposits.slice(0, deposits.length), deposits));
  for (let i = 0; i < 200; i += 1) paint = p.advancePaint(paint, { x: -1, y: 1 }, 0.05, 0.2);
  assert.ok(paint.blobs.every((blob) => blob.wetness === 0 && blob.vx === 0 && blob.vy === 0));
  assert.equal(p.advancePaint(paint, { x: 1, y: -1 }, 0.05, 0.2), paint, "settled paint cannot slide indefinitely");
  assert.ok(paint.blobs.every((blob) => blob.deposits.length <= p.MAX_POUR_DEPOSITS));
});

test("drying and saving retain all laid pigment and permanently freeze existing paint", () => {
  let wet = p.pourPaint(p.emptyPainting(), { x: 0.3, y: 0.4 }, ["#63418f"], "dry");
  for (let i = 0; i < 25; i += 1) wet = p.advancePaint(wet, { x: 1, y: 0 }, 0.05, 0.3);
  const dried = p.dryPainting(wet);
  assert.ok(dried.blobs.every((blob) => blob.wetness === 0));
  assert.equal(p.advancePaint(dried, { x: -1, y: 0 }, 0.05, 0.3), dried);
  assert.ok(coverage(dried) >= coverage(wet));
  const art = p.makeArtwork(wet, "Dry study", "dry-art");
  assert.deepEqual(art.blobs.map((blob) => blob.deposits), dried.blobs.map((blob) => blob.deposits));
  const secondCup = p.pourPaint(dried, { x: 0.65, y: 0.5 }, ["#e2bd76"], "new");
  const moved = p.advancePaint(secondCup, { x: -1, y: 0 }, 0.05, 0.3);
  assert.equal(moved.blobs[0], dried.blobs[0], "a new pour does not revive old dried pigment");
});

test("saved artwork validation rejects malformed/oversized data and freezes motion", () => {
  const art = p.makeArtwork(p.pourPaint(p.emptyPainting(), { x: 0.5, y: 0.5 }, ["#208aa0"], "valid"), "A study", "valid-art");
  assert.deepEqual(p.restorePaintArtwork(JSON.parse(JSON.stringify(art))), art);
  assert.equal(p.restorePaintArtwork({ ...art, id: "<script>" }), null);
  assert.equal(p.restorePaintArtwork({ ...art, background: "url(https://tracker.invalid)" }), null);
  assert.equal(p.restorePaintArtwork({ ...art, createdAt: "not a date" }), null);
  assert.equal(p.restorePaintArtwork({ ...art, blobs: Array(p.MAX_POUR_BLOBS + 1).fill(art.blobs[0]) }), null);
  assert.equal(p.restorePaintArtwork({ ...art, blobs: [{ ...art.blobs[0], deposits: Array(p.MAX_POUR_DEPOSITS + 1).fill(art.blobs[0].deposits[0]) }] }), null);
  assert.equal(p.restorePaintArtwork({ ...art, blobs: [{ ...art.blobs[0], x: Infinity }] }), null);
  const clamped = p.restorePaintArtwork({ ...art, blobs: [{ ...art.blobs[0], x: 200, y: -5, vx: "malformed velocity is discarded", wetness: 1 }] });
  assert.equal(clamped.blobs[0].x, 1);
  assert.equal(clamped.blobs[0].y, 0);
  assert.equal(clamped.blobs[0].wetness, 0);
  assert.equal(clamped.blobs[0].vx, 0);
  const legacyBlob = { ...art.blobs[0] };
  delete legacyBlob.deposits; delete legacyBlob.wetness; delete legacyBlob.age; delete legacyBlob.order;
  assert.ok(p.restorePaintArtwork({ ...art, blobs: [legacyBlob] }), "old artwork is still accepted");
});

test("SVG exports the same texture/settled geometry and escapes untrusted titles", () => {
  let paint = p.pourPaint(p.emptyPainting("#142735"), { x: 0.5, y: 0.5 }, ["#208aa0"], "svg-pour");
  paint = p.startStroke(paint, { x: 0.1, y: 0.2 }, "#e2bd76", 0.04, "svg-brush");
  paint = p.extendStroke(paint, { x: 0.8, y: 0.7 });
  const art = p.makeArtwork(paint, '<script>& "Painting"', "svg-art");
  const svg = p.paintArtworkToSvg(art);
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes("&lt;script&gt;&amp; &quot;Painting&quot;"));
  assert.ok(!svg.includes("<script>"));
  assert.ok(svg.includes('fill="#142735"'));
  assert.ok(!svg.includes("http://") || svg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(!/(href=|foreignObject|onload=|NaN|Infinity)/.test(svg));
  const layers = p.paintLayers(art);
  assert.equal((svg.match(/<path /g) || []).length, layers.length);
  for (const layer of layers) assert.ok(svg.includes(layer.d));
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
    await Renderer.act(async () => { button.props.onPress(); await Promise.resolve(); });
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

    await Renderer.act(() => tree.unmount());
    const initial = p.makeArtwork(p.startStroke(p.emptyPainting("#142735"), { x: 0.2, y: 0.3 }, "#e2bd76", 0.03, "old-stroke"), "A saved study", "edit-art");
    let saveCalls = 0;
    let rejectSave;
    let attempted;
    const pending = new Promise((_resolve, reject) => { rejectSave = reject; });
    await Renderer.act(() => {
      tree = Renderer.create(React.createElement(component.exports.default, {
        initialArtwork: initial,
        onBack: () => { backCalls += 1; },
        onSave: (art) => { attempted = art; saveCalls += 1; return pending; },
        onExport: async () => { throw new Error("Sharing cancelled. Your painting is still here."); },
      }));
    });
    assert.equal(tree.root.findByProps({ testID: "paint-title" }).props.value, initial.title);
    await press("‹ Island");
    assert.equal(backCalls, 3, "unchanged loaded artwork closes without a misleading unsaved warning");
    await draw();
    const save = tree.root.findAllByType("Pressable").find((node) => node.findAllByType("Text").some((label) => label.props.children === "Dry & save to gallery"));
    await Renderer.act(() => { save.props.onPress(); save.props.onPress(); });
    assert.equal(saveCalls, 1, "duplicate presses cannot create duplicate saves");
    assert.equal(attempted.id, initial.id);
    assert.equal(attempted.background, initial.background);
    assert.equal(attempted.strokes.length, 2);
    assert.equal(new Set(attempted.strokes.map((stroke) => stroke.id)).size, 2);
    await Renderer.act(async () => { rejectSave(new Error("Device storage is full. Export a copy and try again.")); await Promise.resolve(); });
    assert.ok(textPresent("Device storage is full"));
    assert.ok(!textPresent("Your canvas is waiting"));
    await press("Share");
    assert.ok(textPresent("Sharing cancelled"));
    assert.ok(!textPresent("The sharing action finished"));
    await press("‹ Island");
    assert.equal(backCalls, 3, "failed save does not mark edited artwork clean");
    assert.ok(textPresent("Leave this unsaved canvas?"));
    count += 1;
    console.log("PASS editing keeps saved identity; pending/failed saves and cancelled export retain the canvas");
  } finally {
    if (tree) await Renderer.act(() => tree.unmount());
    global.requestAnimationFrame = oldRaf;
    global.cancelAnimationFrame = oldCancel;
  }
}

testScreenSafety().then(() => console.log(`${count} creative paint regressions passed`)).catch((error) => { console.error(error); process.exitCode = 1; });
