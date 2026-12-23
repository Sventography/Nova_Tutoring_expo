"use strict";
const assert = require("node:assert/strict");
const ts = require("typescript");
const { fixture, source } = require("./arg-fixture.cjs");
const app = fixture();
const { PAGES } = app.artifacts;
const tab = name => source("app/(tabs)/" + name + ".tsx");

function surfaces() {
  const island = tab("island");
  const shop = tab("shop");
  const journal = tab("journal");
  const cards = tab("flashcards");
  const history = tab("history");
  const focus = source("app/focus-practice.tsx");
  const placements = [
    [island, ["chart", "signature", "return", "ticket"]],
    [shop, ["rabbit", "tag", "relay", "pencil", "thimble"]],
    [cards, ["card", "kitchen", "after"]],
    [tab("collections"), ["bookmark", "contact"]],
    [history, ["recent", "log", "margin"]],
    [focus, ["margin"]],
    [tab("certificates"), ["ribbon"]],
  ];
  for (const [screen, ids] of placements) {
    for (const id of ids) assert.ok(screen.includes('<PaperFold id="' + id + '"'), id);
    assert.doesNotMatch(screen, /ClueChoice|Follow the clue|Inspect the pencil marks|Read the old inventory label/);
  }
  assert.match(island, /onOpenArgEntryNote=\{[^}]*openPaper\("garden"\)/);
  assert.match(island, /onOpenLibraryNotebook=\{[^}]*openPaper\("notebook"\)/);
  assert.match(island, /seventeenthStarTelescopeIds\.has\(placementId\)[^{]*\{\s*void openPaper\("chart"\)/);
  assert.match(island, /await findPage\(id, owner\)/);
  const collections = tab("collections");
  assert.ok(collections.indexOf('placeholder="Search cards…"' ) < collections.indexOf('<PaperFold id="bookmark"'));
  const matches = id => {
    const line = collections.split("\n").find(text => text.includes('<PaperFold id="' + id + '"'));
    const pattern = line.trim().match(/^\{\/(.*)\/i\.test\(query\.trim\(\)\)/);
    assert.ok(pattern, id + " must depend on Collections search");
    return new RegExp(pattern[1], "i");
  };
  const name = matches("bookmark"), frame = matches("contact");
  assert.ok(name.test("BUTTON") && !name.test("radio buttons"));
  assert.ok(frame.test("017") && frame.test("17") && frame.test("seventeen") && !frame.test("16"));
  assert.match(cards, /position=\{position\}/);
  assert.match(cards, /flip && position === 2 && <PaperFold id="card"/);
  assert.match(history, /mode === "recent" \? <PaperFold id="recent" \/> : <PaperFold id="log"/);
  assert.doesNotMatch(focus, /markFocusPracticeNoteDiscovered|findPage\(/, "studying cannot unfold a page");
  assert.match(journal, />Clues<\/Text>/);
  assert.match(journal, /recoveredNotes\(state, flags\)/);
  assert.ok(journal.includes('<PageText id={note.id} />'));
  const ink = source("app/components/ArchiveInk.tsx");
  assert.match(ink, /NoraHand[\s\S]*ReenieBeanie\.ttf/);
  assert.match(ink, /nora:\s*\{\s*color: "#9f2539"/i);
  assert.match(ink, /nova:\s*\{\s*color: "#374585"/i);

  const { catalog } = app.load("app/_lib/catalog.ts");
  for (const [sku, id] of [["lantern_keychain", "lantern"], ["cursor_glow", "glow"],
    ["cursor_orb", "orb"], ["cursor_star_trail", "star"]]) {
    assert.ok(catalog.find(item => item.id === sku).desc.endsWith(PAGES[id].body), sku);
    assert.ok(shop.includes('item.id === "' + sku + '" && <InlineTrace id="' + id + '"'), id);
    assert.equal(PAGES[id].author, id === "lantern" ? "nova" : "nora");
  }
  assert.match(shop, /Look closer at the lantern keychain/);
  assert.match(shop, /item.id === "lantern_keychain" && <InlineTrace id="lantern"/);
  assert.match(shop, /item.id === "plushie_bunny_white" && <PaperFold id="rabbit"/);
  assert.doesNotMatch(shop, /lanternSeen|markArchiveFlag|markWhiteRabbitDiscovered/);
  assert.ok(source("app/archive.tsx").includes("getArgEvidenceTrail"));
  assert.ok(source("app/archive-field-notes.tsx").includes("CONTACT_SHEET"));
  assert.ok(source("app/archive-field-notes.tsx").includes("EXPO_PUBLIC_ARCHIVE_INSTAGRAM_POST"));
  assert.ok(source("app/_lib/argEvidenceTrail.ts").includes("Lantern Field Notes"));
  assert.match(tab("island"), /Open the garden paper/);
  assert.match(tab("island"), /router.push\("\/archive"/);
}

// Exercise the real TSX callbacks against the real store. Only React's hook
// slots, focus lifecycle, profile and native view primitives are simulated.
async function foldedPage() {
  const owner = "one";
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const slots = [];
  let position = 0, cleanup;
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useCallback: fn => fn,
    useState(initial) {
      const i = position++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === "function" ? value(slots[i]) : value; }];
    },
    useRef: value => react.useState({ current: value })[0],
  };
  const modules = {
    react: { default: react, ...react },
    "react-native": { StyleSheet: { create: s => s }, View: "View", Pressable: "Pressable", Text: "Text" },
    "expo-router": { useFocusEffect: fn => { if (!cleanup) cleanup = fn(); } },
    "../context/UserContext": { useUser: () => ({ ready: true, session: { user: { id: owner } } }) },
    "../_lib/archiveArtifacts": app.artifacts,
    "../_lib/hiddenArchive": app.archive,
    "./ArchiveInk": { ArchiveInk: "ArchiveInk" },
  };
  const { outputText } = ts.transpileModule(source("app/components/PaperFold.tsx"), {
    fileName: "PaperFold.tsx",
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const ui = {};
  new Function("exports", "require", outputText)(ui, name => modules[name]);
  const tag = ui.PaperFold({ id: "tag" });
  function render() { position = 0; return tag.type(tag.props); }
  function elements(node) {
    return node && typeof node === "object" ? [node, ...node.children.flatMap(elements)] : [];
  }
  const button = () => elements(render()).find(el => el.type === "Pressable");
  const paper = () => elements(render()).find(el => el.type === ui.PageText);

  assert.equal(render(), null);
  await app.archive.findPage("garden", owner);
  await app.archive.findPage("lantern", "other");
  await tick();
  assert.equal(render(), null, "another reader's light does not unlock this tag");
  await app.archive.findPage("lantern", owner);
  await tick();
  assert.equal(button().props.accessibilityState.expanded, false);
  assert.equal(paper(), undefined);
  assert.equal((await app.archive.readPages(owner)).has("tag"), false);

  const write = app.storage.setItem;
  app.storage.setItem = async () => { throw Error("no space"); };
  button().props.onPress();
  await tick();
  assert.equal(paper(), undefined);
  assert.ok(elements(render()).some(el => el.props?.accessibilityRole === "alert"));
  app.storage.setItem = write;
  button().props.onPress();
  await tick();
  assert.equal(button().props.accessibilityState.expanded, true);
  const page = ui.PageText(paper().props);
  assert.equal(page.props.author, "nora");
  assert.equal(page.children[0], PAGES.tag.body);
  assert.deepEqual((await app.notes(owner)).find(n => n.id === "tag"), { id: "tag", ...PAGES.tag });
  button().props.onPress();
  await tick();
  assert.equal(paper(), undefined);
  cleanup();
  assert.equal(render(), null);

  // Expand Nora's archived attempts on the actual History fold. Looking at
  // alternative attempts must leave the Journal and original marks alone.
  const lead = ["tag","chart","signature","rabbit","card","bookmark","recent","margin","notebook",
    "glow","star","orb","opening","contact","relay","draft","return"];
  for (const id of lead) await app.state.saveLeaf(id, owner);
  cleanup = undefined;
  slots.length = 0;
  const log = ui.PaperFold({id:"log"});
  function history() { position = 0; return log.type(log.props); }
  const header = () => elements(history()).find(el => el.type === "Pressable");
  assert.equal(history(), null);
  await tick();
  header().props.onPress();
  const attempts = elements(history()).find(el => typeof el.type === "function");
  assert.ok(attempts);
  const rows = attempts.type(attempts.props).children.flat();
  const actions = rows.filter(el => el.type === "Pressable");
  assert.equal(actions.length, 4);
  const before = await app.notes(owner);
  const target = actions.find(el => el.props.accessibilityLabel === "17 stars, 10 seconds of quiet");
  assert.ok(target);
  for (const el of actions) {
    if (el === target) continue;
    el.props.onPress();
    await tick();
    assert.deepEqual(await app.notes(owner), before);
  }
  target.props.onPress();
  await tick();
  assert.deepEqual(await app.notes(owner), [...before, {id:"log", ...PAGES.log}]);
  assert.ok(elements(history()).some(el => el.type === ui.PageText && el.props.id === "log"));
  cleanup();
}

function lanternOptIn() {
  const src = source("app/components/PaperFold.tsx");
  assert.match(src, /Read the handwritten line/);
  assert.doesNotMatch(src, /useFocusEffect\(useCallback\(\(\) => \{\s*if \(ready\) void findPage\(id, owner\)/);
}

surfaces();
lanternOptIn();
foldedPage().then(() => console.log("PASS: physical placements, silent discovery, locked folds, retry, ink and Journal copies."))
  .catch(error => { console.error(error); process.exitCode = 1; });
