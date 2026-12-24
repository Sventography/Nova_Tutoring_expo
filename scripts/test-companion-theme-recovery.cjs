"use strict";
// Exercise the components with a local React renderer, stubbed native views
// and in-memory storage. No device, purchase, native module or account needed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { act, create } = require("react-test-renderer");
global.IS_REACT_ACT_ENVIRONMENT = true;
const source = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

function load(fileName, deps) {
  const { outputText, diagnostics } = ts.transpileModule(source(fileName), {
    fileName, reportDiagnostics: true, compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    },
  });
  assert.deepEqual(diagnostics, []);
  const result = {};
  new Function("exports", "require", outputText)(result, id => {
    if (id === "react" || id === "react/jsx-runtime") return require(id);
    assert.ok(Object.hasOwn(deps, id), "Unexpected import " + id);
    return deps[id];
  });
  return result;
}

async function portraits() {
  const Presence = load("app/components/CompanionPresence.tsx", {
    "react-native": { Image: "Image", View: "View", Text: "Text", StyleSheet: { create: x => x } },
    "expo-linear-gradient": { LinearGradient: "Gradient" },
    "react-native-reanimated": {
      default: { View: "View", Text: "Text" }, Easing: { inOut: x => x },
      useSharedValue: value => React.useRef({ value }).current,
      useAnimatedStyle: () => ({}), cancelAnimation: () => {},
    },
    "../../features/immersive/useDecorativeMotion": {
      useDecorativeMotion: () => ({ paused: true, reduced: true }),
    },
    "./companionStageArt": {
      legendaryVisualForId: () => null, stageFrameFor: () => ({ width: 90, height: 110 }),
      stageArtForCompanion: id => id === "blank" ? null : { source: 11, kind: "cutout" },
    },
  }).default;
  const view = (id, image) => React.createElement(Presence, { companionId: id, image, fallbackLabel: id });
  let tree;
  await act(async () => { tree = create(view("Owl", 22)); });
  const image = () => tree.root.findByType("Image").props;
  const fail = () => act(async () => { image().onError(); });
  const labeled = label => {
    assert.equal(tree.root.findAllByType("Image").length, 0);
    assert.ok(tree.root.findAllByType("Text").some(e => e.props.children === label));
  };
  assert.equal(image().source, 11);
  await fail();
  assert.equal(image().source, 22);
  await fail();
  labeled("Owl");
  await act(async () => { tree.update(view("Fox", 11)); });
  assert.equal(image().source, 11);
  await fail();
  labeled("Fox"); // Two identical sources must not leave a failed Image mounted.
  await act(async () => { tree.update(view("blank", null)); });
  labeled("blank");
  await act(async () => { tree.unmount(); });
}

async function themes() {
  const writes = [];
  let selected, saved, purchases;
  const { ThemeProvider, useTheme } = load("app/context/ThemeContext.tsx", {
    "../../features/theme/themeContrast": load("features/theme/themeContrast.ts", {}),
    "@react-native-async-storage/async-storage": { default: {
      getItem: async key => { assert.equal(key, "@nova/themeId.user.reader"); return saved; },
      setItem: async (key, value) => { writes.push([key, value]); },
    } },
    "./UserContext": { useUser: () => ({ supabaseUserId: "reader" }) },
    "./PurchasesContext": { usePurchases: () => ({ purchases, purchasesReady: true }) },
  });
  function Probe() { selected = useTheme(); return null; }
  for (const id of ["theme_pink", "pink", "theme:pink-dawn", "theme:pink_dawn", "pink_dawn", "theme:pink"]) {
    for (const owned of [true, false]) {
      saved = id;
      purchases = { [id]: owned };
      writes.length = 0;
      let tree;
      await act(async () => { tree = create(React.createElement(ThemeProvider, {}, React.createElement(Probe))); });
      assert.equal(selected.themeId, owned ? "theme:pink" : "theme:default", id);
      assert.deepEqual(writes, [], "hydration does not overwrite an old selection");
      await act(async () => { selected.setThemeById("theme:default"); });
      assert.equal(selected.themeId, "theme:default");
      assert.deepEqual(writes, [["@nova/themeId.user.reader", "theme:default"]]);
      await act(async () => { tree.unmount(); });
    }
  }
}

(async () => {
  await portraits();
  await themes();
  console.log("PASS: portrait fallback, companion switch, owned and unowned Pink Dawn aliases, Classic reset");
})().catch(error => { console.error(error); process.exitCode = 1; });
