// Render the real daily prompt and Discover tour with their real shared gate.
// Controlled storage and clocks exercise delayed lookup/write, replay, owner
// changes and immersive learning without accounts, services or device timers.
"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const React = require("react");
const { act, create } = require("react-test-renderer");
const ts = require("typescript");
global.IS_REACT_ACT_ENVIRONMENT = true;
const prefix = "@nova/dailyGreeting.v1:";
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const islandFile = "app/(tabs)/island.tsx";
const islandSource = ts.createSourceFile(islandFile, fs.readFileSync(path.join(__dirname, "..", islandFile), "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function islandNode(predicate) {
  let result;
  function visit(node) {
    if (!result && predicate(node)) result = node;
    if (!result) ts.forEachChild(node, visit);
  }
  visit(islandSource);
  assert.ok(result, "missing real Island guide callback");
  return result;
}
const islandGuideEffect = islandNode(node => ts.isCallExpression(node) && node.expression.getText() === "useEffect" &&
  node.arguments[0].getText().includes("showGuideIfNeeded")).arguments[0];
const islandQuietCondition = islandNode(node => ts.isCallExpression(node) && node.expression.getText() === "usePauseDailyWelcome")
  .arguments[0].getText();
function sourceFunction(node, scope) {
  const code = ts.transpileModule("const callback = " + node.getText() + ";", {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function(...Object.keys(scope), code + "\nreturn callback;")(...Object.values(scope));
}

async function fixture(t, settings = {}) {
  let now = 0, sequence = 0, current, tree;
  const timers = new Map(), listeners = new Set(), values = new Map(settings.values || []), reads = [], writes = [];
  function schedule(fn, delay, repeat = 0) {
    const id = ++sequence;
    timers.set(id, { fn, due: now + delay, repeat });
    return id;
  }
  const clock = {
    setTimeout: (fn, ms) => schedule(fn, ms), clearTimeout: id => timers.delete(id),
    setInterval: (fn, ms) => schedule(fn, ms, ms), clearInterval: id => timers.delete(id),
  };
  const storage = {
    getItem: key => {
      reads.push(key);
      return settings.getItem?.(key, values) ?? Promise.resolve(values.get(key) ?? null);
    },
    setItem: (key, value) => {
      writes.push([key, value]);
      values.set(key, value);
      return settings.setItem?.(key, value) ?? Promise.resolve();
    },
  };
  const rn = {
    View: "View", Text: "Text", Image: "Image", Pressable: "Pressable", StyleSheet: { create: value => value },
    AppState: { addEventListener: (_event, fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; } },
  };
  function load(file, extras = {}) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    const code = ts.transpileModule(source, { fileName: file, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    const mocks = {
      react: React, "react/jsx-runtime": require("react/jsx-runtime"), "react-native": rn,
      "@react-native-async-storage/async-storage": storage, ...extras,
    };
    const out = {};
    new Function("exports", "require", ...Object.keys(clock), code)(out, id => {
      assert.ok(Object.hasOwn(mocks, id), "missing mock " + id);
      return mocks[id];
    }, ...Object.values(clock));
    return out;
  }
  const gate = load("features/engagement/DailyWelcomeGate.tsx");
  const daily = load("app/components/DailyWelcomeModal.tsx", {
    "../../features/engagement/DailyWelcomeGate": gate,
    "../../features/immersive/useImmersiveMode": { useIsImmersive: () => current.immersive },
    "expo-router": { useRouter: () => ({ push: () => {} }) },
    "./NovaGuideOverlay": { __esModule: true, default: props => React.createElement("daily-overlay", props) },
    "../context/DailyDealContext": { useDailyDeal: () => ({ ready: true, deal: null }) },
    "../context/UserContext": { useUser: () => ({ supabaseUserId: current.owner, username: current.owner || "Guest", user: null }) },
    "../context/EventsContext": { useNovaEvents: () => ({ activeEvent: null, points: 0, maxPoints: 10, unclaimedRewardCount: 0 }) },
  }).default;
  const tour = load("app/components/DiscoveryTour.tsx", {
    "../../features/engagement/DailyWelcomeGate": gate,
    "@react-navigation/native": { useIsFocused: () => current.focused },
    "@expo/vector-icons": { Ionicons: "icon" },
    "../context/ThemeContext": { useTheme: () => ({ tokens: { text: "#fff" } }) },
    "./ShadowLab": { __esModule: true, default: props => React.createElement("shadow", props) },
    "../assets/guide/nova_guide.png": 1,
  }).default;
  function IslandGuideFlow() {
    const [guideChecked, setGuideChecked] = React.useState(false);
    const [showIslandGuide, setShowIslandGuide] = React.useState(false);
    const focusedScreen = current.islandFocused;
    const quiet = new Function("focusedScreen", "guideChecked", "showIslandGuide", "return " + islandQuietCondition)(
      focusedScreen, guideChecked, showIslandGuide);
    gate.usePauseDailyWelcome(quiet);
    const owner = current.owner ?? "guest";
    React.useEffect(sourceFunction(islandGuideEffect, {
      islandBuilder: { ready: true }, islandGuideOwner: owner, ISLAND_GUIDE_PREFIX: "@nova/islandGuide.v2:",
      AsyncStorage: storage, setGuideChecked, setShowIslandGuide, ...clock,
    }), [owner]);
    return React.createElement("island-guide", { visible: focusedScreen && showIslandGuide,
      onDismiss: () => setShowIslandGuide(false) });
  }
  function Harness(props) {
    current = props;
    return React.createElement(gate.DailyWelcomeGateProvider, null,
      React.createElement(daily),
      React.createElement(tour, { key: "tour/" + (props.owner ?? "guest"), storageKey: "tour/" + (props.owner ?? "guest") }),
      props.island ? React.createElement(IslandGuideFlow, { key: "island/" + (props.owner ?? "guest") }) : null);
  }
  const props = { owner: null, immersive: false, focused: true, island: false, islandFocused: false, ...settings.props };
  await act(async () => { tree = create(React.createElement(Harness, props)); });
  t.after(async () => { if (tree) await act(async () => tree.unmount()); });
  const text = node => node.findAllByType("Text").map(child => child.children.join("")).join(" ");
  const api = {
    reads, writes, values, timers, listeners,
    visible: () => tree.root.findByType("daily-overlay").props.visible,
    title: () => tree.root.findByType("daily-overlay").props.title,
    islandVisible: () => tree.root.findByType("island-guide").props.visible,
    async dismissIsland() { await act(async () => tree.root.findByType("island-guide").props.onDismiss()); },
    dailyWrites: owner => writes.filter(([key]) => key === prefix + (owner ?? "guest")),
    settle: async () => act(async () => {}),
    async update(patch) { Object.assign(props, patch); await act(async () => tree.update(React.createElement(Harness, props))); },
    async press(pattern) {
      const button = tree.root.findAllByType("Pressable").find(node => pattern.test(text(node)));
      assert.ok(button, "missing control " + pattern);
      await act(async () => button.props.onPress());
    },
    async dismiss() { await act(async () => tree.root.findByType("daily-overlay").props.onDismiss()); },
    async advance(ms) {
      await act(async () => {
        now += ms;
        for (const [id, timer] of [...timers]) {
          if (timer.due > now) continue;
          if (timer.repeat) timer.due = now + timer.repeat;
          else timers.delete(id);
          timer.fn();
        }
      });
    },
    async unmount() { await act(async () => tree.unmount()); tree = null; },
  };
  return api;
}

test("fresh guest lookup and tour defer the daily prompt without consuming its daily marker", async t => {
  const lookup = deferred();
  const f = await fixture(t, { getItem: key => key === "tour/guest" ? lookup.promise : undefined });
  await f.advance(2000);
  assert.equal(f.visible(), false);
  assert.equal(f.reads.includes(prefix + "guest"), false);
  await act(async () => lookup.resolve(null));
  await f.advance(2000);
  assert.equal(f.visible(), false);
  assert.equal(f.dailyWrites(null).length, 0);
  await f.press(/^Start this lesson$/);
  await f.press(/^Save to my discoveries$/);
  await f.press(/^My learning journey$/);
  await f.press(/^Finish tour$/);
  await f.advance(700);
  assert.equal(f.visible(), true);
  assert.equal(f.dailyWrites(null).length, 1);
});

test("a returning learner keeps the normal once-per-day prompt and replay stays quiet", async t => {
  const f = await fixture(t, { values: [["tour/guest", "seen"]] });
  await f.advance(700);
  assert.equal(f.visible(), true);
  await f.dismiss();
  await f.press(/^Replay Discover tour$/);
  await f.advance(61000);
  assert.equal(f.visible(), false);
  await f.press(/^Skip tour$/);
  await f.advance(700);
  assert.equal(f.visible(), false);
  assert.equal(f.dailyWrites(null).length, 1);
});

test("replay and immersive lessons postpone an unseen daily prompt until learning ends", async t => {
  const f = await fixture(t, { values: [["tour/guest", "seen"]] });
  await f.press(/^Replay Discover tour$/);
  await f.advance(2000);
  assert.equal(f.dailyWrites(null).length, 0);
  await f.press(/^Skip tour$/);
  await f.update({ immersive: true });
  await f.advance(61000);
  assert.equal(f.visible(), false);
  assert.equal(f.dailyWrites(null).length, 0);
  await f.update({ immersive: false });
  await f.advance(700);
  assert.equal(f.visible(), true);
  assert.equal(f.dailyWrites(null).length, 1);
});

test("a background Discover tour does not block a different focused screen", async t => {
  const f = await fixture(t, { props: { focused: false } });
  await f.advance(700);
  assert.equal(f.visible(), true);
  assert.equal(f.dailyWrites(null).length, 1);
});

test("an owner switch discards a stale greeting lookup and preserves the new owner's tour", async t => {
  const oldRead = deferred();
  const f = await fixture(t, { props: { owner: "a" }, values: [["tour/a", "seen"]],
    getItem: key => key === prefix + "a" ? oldRead.promise : undefined });
  await f.advance(700);
  await f.update({ owner: "b" });
  await act(async () => oldRead.resolve(null));
  await f.advance(2000);
  assert.equal(f.visible(), false);
  assert.equal(f.dailyWrites("a").length, 0);
  assert.equal(f.dailyWrites("b").length, 0);
  await f.press(/^Skip tour$/);
  await f.advance(700);
  assert.equal(f.visible(), true);
  assert.match(f.title(), /b!/);
  assert.equal(f.dailyWrites("b").length, 1);
});

test("a tour starting during a greeting write defers that greeting rather than losing it", async t => {
  const write = deferred();
  const f = await fixture(t, { values: [["tour/guest", "seen"]],
    setItem: key => key === prefix + "guest" ? write.promise : undefined });
  await f.advance(700);
  assert.equal(f.dailyWrites(null).length, 1);
  await f.press(/^Replay Discover tour$/);
  await act(async () => write.resolve());
  assert.equal(f.visible(), false);
  await f.press(/^Skip tour$/);
  assert.equal(f.visible(), true);
  await f.advance(700);
  assert.equal(f.dailyWrites(null).length, 1);
});

test("failed tour preferences do not suppress prompts forever and unmount clears timers/listeners", async t => {
  const f = await fixture(t, { getItem: key => key === "tour/guest" ? Promise.reject(Error("fixture read failure")) : undefined });
  await f.advance(700);
  assert.equal(f.visible(), true);
  await f.press(/^Replay Discover tour$/);
  assert.equal(f.visible(), false);
  await f.unmount();
  assert.equal(f.timers.size, 0);
  assert.equal(f.listeners.size, 0);
});

test("skipping Discover straight to Island waits for the initial guide lookup and dismissal", async t => {
  const guideLookup = deferred();
  const f = await fixture(t, { getItem: key => key.startsWith("@nova/islandGuide.v2:") ? guideLookup.promise : undefined });
  await f.press(/^Skip tour$/);
  await f.update({ focused: false, island: true, islandFocused: true });
  await f.advance(2000);
  assert.equal(f.visible(), false);
  assert.equal(f.dailyWrites(null).length, 0);
  await act(async () => guideLookup.resolve(null));
  assert.equal(f.islandVisible(), true);
  await f.advance(2000);
  assert.equal(f.visible(), false);
  await f.dismissIsland();
  await f.advance(700);
  assert.equal(f.islandVisible(), false);
  assert.equal(f.visible(), true);
  assert.equal(f.dailyWrites(null).length, 1);
});

test("a late preferences reply cannot close an explicitly replayed tour", async t => {
  const lookup = deferred();
  const f = await fixture(t, { getItem: key => key === "tour/guest" ? lookup.promise : undefined });
  await f.press(/^Replay Discover tour$/);
  await act(async () => lookup.resolve("seen"));
  await f.advance(2000);
  assert.equal(f.visible(), false);
  assert.equal(f.dailyWrites(null).length, 0);
  await f.press(/^Skip tour$/);
  await f.advance(700);
  assert.equal(f.visible(), true);
});
