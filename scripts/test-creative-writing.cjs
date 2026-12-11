const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
function load(relativePath, fakeRequire = require) {
  const output = ts.transpileModule(fs.readFileSync(path.join(root, relativePath), "utf8"), {
    fileName: relativePath,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = { exports: {} };
  new Function("module", "exports", "require", output)(mod, mod.exports, fakeRequire);
  return mod.exports;
}
const writing = load("features/creativeIsland/writing.ts");
const progress = load("features/creativeIsland/progress.ts");
let passed = 0;
function test(name, run) { run(); passed++; console.log("PASS " + name); }

test("review findings contain exact source evidence and honest measurable repetition", () => {
  const source = "Lantern light met the sea. I lifted the lantern. The lantern made a path.\n\nMy hands shook, but I went on.";
  const review = writing.reviewWriting(source, "prose");
  assert.equal(review.paragraphs, 2);
  assert.equal(review.sentences, 4);
  assert.equal(review.observations.length, 5);
  for (const item of review.observations) assert.ok(source.includes(item.evidence), item.category + " must quote actual source");
  assert.match(review.observations.find((item) => item.category === "Repetition").finding, /3 times/);
  assert.equal(writing.reviewWriting(" ").observations.length, 0);
  assert.match(writing.reviewWriting(source, "poem").observations[4].finding, /nonempty line/);
  assert.match(writing.reviewWriting(source, "letter").observations[4].suggestion, /recipient/);
});

test("all layout previews preserve every word, punctuation mark and Unicode symbol", () => {
  const source = "Dear Mira,\nThe café was quiet, and the sea held its breath. I brought a shell. It shone. We listened.\n\nWith love,\nÉmilie 🌊";
  for (const style of ["prose", "poem", "letter"]) {
    const preview = writing.previewLayout(source, style);
    assert.equal(preview.source, source);
    assert.equal(preview.blocked, false);
    assert.equal(preview.result.replace(/\s/g, ""), source.replace(/\s/g, ""));
  }
  assert.match(writing.previewLayout(source, "letter").result, /Dear Mira,\n\n/);
  const poem = writing.previewLayout("One two three four five six seven eight nine ten.", "poem");
  assert.equal(poem.result, "One two three four five six seven\neight nine ten.");
  const atLimit = "A. ".repeat(1333);
  const refused = writing.previewLayout(atLimit, "prose");
  assert.equal(refused.blocked, true);
  assert.equal(refused.result, atLimit, "Never silently truncate a writer's draft");
  const unusual = "?!A beginning. A middle. An ending.";
  const protectedText = writing.previewLayout(unusual, "prose");
  assert.equal(protectedText.result.replace(/\s/g, ""), unusual.replace(/\s/g, ""));
});

test("optional phrase edits are individually selected, case-preserving and bounded", () => {
  const source = "Due to the fact that the bridge had fallen, a large number of people waited in order to cross.";
  const candidates = writing.phraseCandidates(source);
  assert.equal(candidates.length, 3);
  assert.equal(candidates[0].after, "Because");
  for (const candidate of candidates) {
    assert.equal(source.slice(candidate.start, candidate.end), candidate.before);
    assert.ok(source.includes(candidate.context));
  }
  const none = writing.previewTightening(source, [], "prose");
  assert.equal(none.result, source);
  const one = writing.previewTightening(source, [candidates[0].id], "prose");
  assert.equal(one.result, "Because the bridge had fallen, a large number of people waited in order to cross.");
  assert.equal(writing.previewTightening(source, ["forged"], "prose").result, source);
  assert.equal(writing.phraseCandidates("IN ORDER TO listen")[0].after, "TO");
  assert.equal(writing.phraseCandidates("In order tomorrow we sail.").length, 0);
  assert.equal(writing.phraseCandidates("in order to listen. ".repeat(60)).length, 8);
});

test("preview application refuses stale drafts; undo and redo retain manual edits", () => {
  const source = "In order to leave, she lifted the anchor. The island waited.";
  const candidate = writing.phraseCandidates(source)[0];
  const preview = writing.previewTightening(source, [candidate.id], "prose");
  const initial = writing.newWritingHistory(source);
  let revised = writing.applyWritingPreview(initial, preview);
  assert.equal(initial.present.body, source);
  assert.notEqual(revised.present.body, source);
  assert.equal(writing.undoWriting(revised).present.body, source);
  assert.equal(writing.redoWriting(writing.undoWriting(revised)).present.body, revised.present.body);
  const edited = { ...revised, present: { ...revised.present, body: revised.present.body + " Then she returned." } };
  assert.equal(writing.redoWriting(writing.undoWriting(edited)).present.body, edited.present.body);
  assert.equal(writing.applyWritingPreview(edited, preview), edited, "An old preview cannot replace new writing");
  const blocked = { ...preview, source: revised.present.body, result: "x".repeat(4001), blocked: false };
  assert.equal(writing.applyWritingPreview(revised, blocked), revised);
});

test("HTML-like text remains literal in reviews and previews", () => {
  const source = '<script>alert("A quiet sea.")</script>\n\nIn order to leave, I held <b>your</b> hand. 🖌️';
  const reviewed = writing.reviewWriting(source);
  for (const item of reviewed.observations) assert.ok(source.includes(item.evidence));
  const preview = writing.previewLayout(source, "poem");
  assert.equal(preview.result.replace(/\s/g, ""), source.replace(/\s/g, ""));
  assert.ok(preview.result.includes("<script>"));
});

async function testEditorSafety() {
  const React = require("react");
  const Renderer = require("react-test-renderer");
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const module = load("components/creativeIsland/WritingWorkshop.tsx", (name) => {
    if (name === "react-native") return { KeyboardAvoidingView: "KeyboardAvoidingView", Pressable: "Pressable", ScrollView: "ScrollView", View: "View", Text: "Text", TextInput: "TextInput", StyleSheet: { create: (value) => value }, Platform: { OS: "ios" } };
    if (name === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) };
    if (name.endsWith("creativeIsland/progress")) return progress;
    if (name.endsWith("creativeIsland/writing")) return writing;
    return require(name);
  });
  let tree;
  const labelText = (node) => node.findAllByType("Text").map((label) => Array.isArray(label.props.children) ? label.props.children.join("") : String(label.props.children)).join(" ");
  const button = (label) => {
    const match = tree.root.findAllByType("Pressable").find((node) => labelText(node) === label);
    assert.ok(match, "Button exists: " + label);
    return match;
  };
  const press = async (label) => { await Renderer.act(async () => { button(label).props.onPress(); }); };
  const textPresent = (text) => tree.root.findAllByType("Text").some((node) => typeof node.props.children === "string" && node.props.children.includes(text));
  let backCalls = 0;
  let saves = 0;
  let payload;
  let exportPayload;
  let resolvedCancellation = false;
  const source = "A new beginning appeared at the edge of the quiet sea. I stepped closer, and the water shone.";
  const initial = { id: "existing-story", title: "The sea", body: source, presentation: "prose" };
  try {
    await Renderer.act(() => { tree = Renderer.create(React.createElement(module.default, {
      initialStory: initial, onBack: () => backCalls++, onSave: async (story) => { saves++; payload = story; throw new Error("Storage full"); },
      onExport: async (story) => { exportPayload = story; if (resolvedCancellation) return "Sharing canceled. Your creation is unchanged."; throw new Error("User cancelled"); },
    })); });
    await press("‹ Back to your world");
    assert.equal(backCalls, 1, "Unchanged saved writing can close without discard confirmation");
    await press("Poem");
    await press("Try a layout");
    await press("Preview poem lines");
    assert.equal(tree.root.findByProps({ accessibilityLabel: "Your story" }).props.value, source, "Preview never mutates the draft");
    await press("Apply preview");
    const applied = tree.root.findByProps({ accessibilityLabel: "Your story" }).props.value;
    assert.notEqual(applied, source);
    await press("Undo");
    assert.equal(tree.root.findByProps({ accessibilityLabel: "Your story" }).props.value, source);
    await press("Redo");
    assert.equal(tree.root.findByProps({ accessibilityLabel: "Your story" }).props.value, applied);
    await press("Keep in my collection");
    assert.equal(saves, 1);
    assert.equal(payload.id, "existing-story");
    assert.equal(payload.presentation, "poem");
    assert.equal(payload.originalBody, source);
    assert.equal(payload.body, applied);
    assert.ok(textPresent("Storage full"));
    assert.equal(tree.root.findByProps({ accessibilityLabel: "Your story" }).props.value, applied, "Rejected save retains text");
    await press("Share");
    assert.equal(exportPayload.body, applied);
    assert.ok(textPresent("User cancelled"));
    resolvedCancellation = true;
    await press("Share");
    assert.ok(textPresent("Sharing canceled. Your creation is unchanged."));
    assert.equal(textPresent("sharing request is ready"), false);
    await press("‹ Back to your world");
    assert.equal(backCalls, 1);
    assert.ok(textPresent("Leave these unsaved changes?"));
    await press("Keep writing");
    assert.equal(tree.root.findByProps({ accessibilityLabel: "Your story" }).props.value, applied);
    passed++;
    console.log("PASS saved-edit hydration, preview isolation, undo/redo, stable IDs, original preservation, rejected save/export and unsaved guard");
  } finally {
    if (tree) await Renderer.act(() => tree.unmount());
  }

  // A second tap during an unresolved local write cannot create a second write.
  let resolveSave;
  let pendingCalls = 0;
  await Renderer.act(() => { tree = Renderer.create(React.createElement(module.default, {
    initialStory: initial, onBack: () => {}, onSave: () => { pendingCalls++; return new Promise((resolve) => { resolveSave = resolve; }); },
  })); });
  try {
    const save = button("Keep in my collection");
    await Renderer.act(() => { save.props.onPress(); save.props.onPress(); });
    assert.equal(pendingCalls, 1);
    assert.ok(button("Keeping your words…").props.disabled);
    await Renderer.act(async () => { resolveSave(); });
    assert.ok(textPresent("Kept in your collection."));
    passed++;
    console.log("PASS repeated asynchronous save is suppressed until completion");
  } finally { await Renderer.act(() => tree.unmount()); }
}

testEditorSafety().then(() => console.log(`${passed} creative writing regressions passed`)).catch((error) => { console.error(error); process.exitCode = 1; });
