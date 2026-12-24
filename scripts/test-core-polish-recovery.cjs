// Exercise the actual screen callbacks and gallery/loader components with
// delayed local storage, a failed 3D module and synthetic viewport events.
// No network, GPU, accounts, transactions or generated audio are used.
"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { create, act } = require("react-test-renderer");
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const options = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true };
function find(file, predicate) {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let match;
  function visit(node) {
    if (!match && predicate(node)) match = node;
    if (!match) ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(match, "missing source callback in " + file);
  return match;
}
function expression(node, scope) {
  const code = ts.transpileModule("const callback = " + node.getText() + ";", { compilerOptions: options }).outputText;
  return new Function(...Object.keys(scope), code + "\nreturn callback;")(...Object.values(scope));
}
const discover = "app/(tabs)/discover.tsx";
function effectNode(contains) {
  return find(discover, node => ts.isCallExpression(node) && node.expression.getText() === "useEffect" &&
    node.arguments[0]?.getText().includes(contains)).arguments[0];
}
const journeyEffect = effectNode("AsyncStorage.getItem(personalKey)");
const progressEffect = effectNode("readDiscoveryProgress");
const journeyChange = find(discover, node => ts.isVariableDeclaration(node) && node.name.getText() === "updateJourney")
  .initializer.arguments[0];
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const settle = async () => { for (let n = 0; n < 8; n++) await Promise.resolve(); };
function storageFixture() {
  const state = { journey: { saved: ["old"], completed: [] }, ready: true, status: "", busy: false, updates: 0 };
  const scope = {
    personalKey: "@nova/journey/account/a", journeyReady: true,
    journeyQueue: { current: Promise.resolve() }, mounted: { current: true },
    AsyncStorage: { getItem: async () => JSON.stringify(state.journey) },
    normalizeJourney: raw => raw,
    updateStoredJourney: async (_, change) => change(state.journey),
    setJourney: next => { state.journey = next; state.updates++; },
    setJourneyReady: value => { state.ready = value; state.updates++; },
    setJourneyStatus: value => { state.status = value; state.updates++; },
    setJourneyBusy: value => { state.busy = value; state.updates++; },
  };
  return { state, scope, load: () => expression(journeyEffect, scope)(),
    save: change => expression(journeyChange, scope)(change) };
}

test("a failed journey reload preserves saved work and the save queue can recover", async () => {
  const f = storageFixture();
  f.scope.AsyncStorage.getItem = async () => { throw Error("storage unavailable"); };
  f.load();
  await f.scope.journeyQueue.current;
  assert.deepEqual(f.state.journey.saved, ["old"]);
  assert.equal(f.state.ready, true);
  assert.match(f.state.status, /Retry loading/);
  f.save(old => ({ ...old, saved: [...old.saved, "new"] }));
  await f.scope.journeyQueue.current;
  await settle();
  assert.deepEqual(f.state.journey.saved, ["old", "new"]);
  assert.equal(f.state.status, "");
  assert.equal(f.state.busy, false);
});

test("a delayed journey read cannot overwrite a newer queued bookmark", async () => {
  const f = storageFixture(), reply = deferred(), calls = [];
  f.scope.AsyncStorage.getItem = () => { calls.push("read"); return reply.promise; };
  f.scope.updateStoredJourney = async (_, change) => { calls.push("write"); return change(f.state.journey); };
  f.load();
  f.save(old => ({ ...old, saved: [...old.saved, "new"] }));
  await settle();
  assert.deepEqual(calls, ["read"]);
  reply.resolve(JSON.stringify({ saved: ["other-window"], completed: [] }));
  await f.scope.journeyQueue.current;
  await settle();
  assert.deepEqual(calls, ["read", "write"]);
  assert.deepEqual(f.state.journey.saved, ["other-window", "new"]);
});

test("leaving Discover does not discard an accepted save or update the retired screen", async () => {
  const f = storageFixture(), reply = deferred();
  let persisted = 0;
  f.scope.updateStoredJourney = async () => { await reply.promise; persisted++; return { saved: ["new"], completed: [] }; };
  f.save(old => old);
  await settle();
  f.scope.mounted.current = false;
  const updates = f.state.updates;
  reply.resolve();
  await f.scope.journeyQueue.current;
  await settle();
  assert.equal(persisted, 1);
  assert.equal(f.state.updates, updates);
});

test("progress failures are visible, retry clears the error and retired reads are ignored", async () => {
  const state = { error: false, opened: ["kept"], streak: null };
  let response = deferred();
  const scope = {
    AsyncStorage: {}, owner: "a", catalogIds: new Set(), openedRef: { current: [] },
    readDiscoveryProgress: () => response.promise,
    setProgressError: value => { state.error = value; },
    setOpened: value => { state.opened = value; }, setStreak: value => { state.streak = value; },
  };
  expression(progressEffect, scope)();
  response.reject(Error("storage failed"));
  await settle();
  assert.equal(state.error, true);
  assert.deepEqual(state.opened, ["kept"]);
  response = deferred();
  expression(progressEffect, scope)();
  response.resolve({ opened: ["recovered"], streak: { count: 2 } });
  await settle();
  assert.equal(state.error, false);
  assert.deepEqual(state.opened, ["recovered"]);
  response = deferred();
  const cleanup = expression(progressEffect, scope)();
  cleanup();
  response.reject(Error("late failure"));
  await settle();
  assert.equal(state.error, false);
});

function load(file, mocks) {
  const code = ts.transpileModule(read(file), { fileName: file, compilerOptions: options }).outputText;
  const result = {};
  new Function("exports", "require", code)(result, id => {
    assert.ok(Object.hasOwn(mocks, id), "missing mock " + id);
    const value = mocks[id];
    return typeof value === "function" && id === "./NovaIsland3DScene" ? value() : value;
  });
  return result;
}
const native = { View: "View", Text: "Text", Pressable: "Pressable", Image: "Image", ActivityIndicator: "ActivityIndicator",
  StyleSheet: { create: value => value }, Platform: { OS: "web" }, PanResponder: { create: handlers => ({ panHandlers: handlers }) } };
const baseMocks = { react: React, "react/jsx-runtime": require("react/jsx-runtime"), "react-native": native };

test("3D retry recovers a failed lazy import and tab blur releases the scroll lock", async t => {
  let imports = 0, retries = 0;
  const loader = load("app/components/island3d/LazyNovaIslandScene.tsx", { ...baseMocks,
    "./NovaIsland3DScene": () => {
      imports++;
      if (imports === 1) throw Error("fixture load failure");
      return { __esModule: true, default: () => React.createElement("scene", { testID: "recovered-scene" }) };
    },
  }).default;
  const boundaryNode = find("app/(tabs)/island.tsx", node => ts.isClassDeclaration(node) && node.name?.getText() === "IslandSceneBoundary");
  const code = ts.transpileModule(boundaryNode.getText(), { compilerOptions: options }).outputText;
  const Boundary = new Function("React", "View", "Text", "Pressable", "Platform", "styles", "require", "exports", code + "\nreturn IslandSceneBoundary;")(
    React, "View", "Text", "Pressable", native.Platform, new Proxy({}, { get: () => ({}) }), require, {});
  function Harness() {
    const [retry, setRetry] = React.useState(0);
    return React.createElement(Boundary, { onError: () => {}, onRetry: () => { retries++; setRetry(n => n + 1); } },
      React.createElement(loader, { key: retry, retryKey: retry }));
  }
  // React intentionally reports a caught fixture error when testing a boundary.
  const previous = console.error;
  console.error = () => {};
  t.after(() => { console.error = previous; });
  let tree;
  await act(async () => { tree = create(React.createElement(Harness)); });
  t.after(() => act(async () => tree.unmount()));
  const button = tree.root.findByType("Pressable");
  assert.match(button.findByType("Text").children.join(""), /Retry 3D/);
  await act(async () => { button.props.onPress(); });
  assert.equal(retries, 1);
  assert.equal(imports, 2);
  assert.equal(tree.root.findByProps({ testID: "recovered-scene" }).type, "scene");
  const release = find("app/(tabs)/island.tsx", node => ts.isCallExpression(node) && node.expression.getText() === "useFocusEffect" &&
    node.arguments[0].getText().includes("setSceneInteracting(false)"));
  let locked = true;
  const onFocus = expression(release.arguments[0].arguments[0], { setSceneInteracting: value => { locked = value; } });
  onFocus()();
  assert.equal(locked, false);
});

test("gallery missing-poster fallback, one active atlas, viewport release and vertical scrolling", async t => {
  const observers = [];
  const previous = global.IntersectionObserver;
  global.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target) { this.target = target; }
    disconnect() { this.disconnected = true; }
  };
  t.after(() => { global.IntersectionObserver = previous; });
  const spins = Object.fromEntries(["tee_nova_glow", "tee_nova_glow_navy", "tee_nova_glow_maroon", "tee_nova_glow_sport_grey"]
    .map(key => [key, { poster: 1, atlas: 2 }]));
  Object.assign(spins, { a: { poster: 10, atlas: 11 }, b: { poster: 20, atlas: 21 } });
  const mocks = { ...baseMocks, "./spins": { spins }, "./hoodiePhotos": { hoodiePhotos: {} },
    "./HoodieViews": {}, "./productGallery": { catalogImage: () => false, hasIllustratedGallery: () => false },
    "../../features/commerce/merchVariants": { variantsFor: sku => [{ sku, label: "Original" }, { sku: "missing", label: "Other" }] },
  };
  for (const color of ["", "_navy", "_maroon", "_sport_grey"]) mocks["../../assets/merch360/tee_nova_glow" + color + "-back.jpg"] = 3;
  const { MerchSpin } = load("components/merch/MerchSpin.tsx", mocks);
  let tree;
  await act(async () => { tree = create(React.createElement(React.Fragment, null,
    ...["a", "b"].map(sku => React.createElement(MerchSpin, { key: sku, sku, onSelect: () => {} }))),
  { createNodeMock: element => ({ nodeType: 1, id: element.props.testID }) }); });
  t.after(() => act(async () => tree.unmount()));
  const stage = sku => tree.root.findByProps({ testID: "spin-" + sku });
  const atlasCount = source => tree.root.findAllByType("Image").filter(node => node.props.source === source).length;
  const rotate = sku => stage(sku).findByProps({ accessibilityLabel: "Rotate right" }).props.onPress();
  assert.equal(atlasCount(11), 0);
  await act(async () => rotate("a"));
  assert.equal(atlasCount(11), 1);
  await act(async () => rotate("b"));
  assert.equal(atlasCount(11), 0);
  assert.equal(atlasCount(21), 1);
  const viewport = observers.find(observer => observer.target.id === "spin-b");
  await act(async () => viewport.callback([{ isIntersecting: false, intersectionRatio: 0 }]));
  assert.equal(atlasCount(21), 0);
  await act(async () => viewport.callback([{ isIntersecting: true, intersectionRatio: 1 }]));
  assert.equal(atlasCount(21), 0, "returning to the viewport keeps the lightweight front image");
  const drag = stage("b").findAllByType("View").find(node => node.props.onMoveShouldSetPanResponder)?.props;
  assert.ok(drag);
  assert.equal(drag.onMoveShouldSetPanResponder(null, { dx: 12, dy: 30 }), false);
  assert.equal(drag.onMoveShouldSetPanResponder(null, { dx: 30, dy: 2 }), true);
  assert.equal(drag.onShouldBlockNativeResponder(), false);
  await act(async () => tree.unmount());
  assert.ok(observers.every(observer => observer.disconnected));
});
