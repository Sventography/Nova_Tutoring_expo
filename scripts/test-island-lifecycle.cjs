// Synthetic React hooks, app-state notifications and clock. No device or GPU required.
// Runs the actual TS lifecycle hooks, native Canvas adapter and theme provider.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const ts = require("typescript");

let now = 0, immersive = false, active = null;
const pending = new Map(), listeners = new Map();
function schedule(fn, delay) {
  const id = Symbol();
  pending.set(id, { fn, due: now + delay });
  return id;
}
function advance(ms) {
  now += ms;
  for (const [id, timer] of pending) {
    if (timer.due <= now) { pending.delete(id); timer.fn(); }
  }
}
function listen(name, fn) {
  const set = listeners.get(name) ?? new Set();
  set.add(fn);
  listeners.set(name, set);
  return { remove: () => set.delete(fn) };
}
function emit(name, value) {
  if (name === "change") appState.currentState = value;
  for (const fn of listeners.get(name) || []) fn(value);
}
function slot() {
  return active.slots[active.index++] ??= {};
}
function changed(prev, next) {
  return !prev || !next || prev.length !== next.length || prev.some((v,i) => !Object.is(v, next[i]));
}
function memo(fn, deps) {
  const s = slot();
  if (changed(s.deps, deps)) { s.deps = deps; s.value = fn(); }
  return s.value;
}
function effect(fn, deps) {
  const s = slot();
  if (!changed(s.deps, deps)) return;
  s.deps = deps;
  active.jobs.push(() => { s.cleanup?.(); s.cleanup = fn(); });
}
function mount(component) {
  const instance = { slots: [], index: 0, jobs: [] };
  return {
    render(arg) {
      active = instance;
      instance.index = 0;
      const result = component(arg);
      for (const job of instance.jobs.splice(0)) job();
      return result;
    },
    unmount() {
      for (const s of instance.slots) s.cleanup?.();
    },
  };
}
const element = (type, props) => ({ type, props });
const appState = { currentState: "active", addEventListener: listen };
const purchases = { "theme:pink": true, "theme:mint": true };
let reply;
const mocks = {
  react: {
    default: { createElement: element },
    useEffect: effect, useLayoutEffect: effect,
    useCallback: (fn, deps) => memo(() => fn, deps),
    useMemo: memo, createContext: () => ({ Provider: "Provider" }),
    useRef: value => memo(() => ({ current: value }), []),
    useState(initial) {
      const s = slot();
      if (!("value" in s)) s.value = typeof initial === "function" ? initial() : initial;
      return [s.value, value => { s.value = typeof value === "function" ? value(s.value) : value; }];
    },
  },
  "react/jsx-runtime": { jsx: element, jsxs: element },
  "react-native": {
    AppState: appState, Platform: { OS: "ios" },
    AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: listen },
  },
  "@react-three/fiber/native": { Canvas: "TestCanvas" },
  "./useImmersiveMode": {useIsImmersive: () => immersive},
  "./UserContext": {useUser: () => ({supabaseUserId: "fixture"})},
  "./PurchasesContext": {usePurchases: () => ({ purchases, purchasesReady: true })},
  "@react-native-async-storage/async-storage": { default: {
    getItem: () => new Promise(resolve => { reply = resolve; }),
    setItem: async () => {},
  }},
};
function load(file) {
  const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, "..", file), "utf8"), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  new Function("exports", "require", "setTimeout", "clearTimeout", "Date", outputText)(
    out, id => { assert.ok(id in mocks, id); return mocks[id]; },
    schedule, id => pending.delete(id), {now: () => now}
  );
  return out;
}

async function test() {
  mocks["../../features/theme/themeContrast"] = load("features/theme/themeContrast.ts");
  const { Canvas } = load("components/islandFiber.ts");
  const lifecycle = mount(load("features/adaptiveIsland/useIslandCanvasLifecycle.ts").useIslandCanvasLifecycle);
  const motion = mount(load("features/immersive/useDecorativeMotion.ts").useDecorativeMotion);
  assert.equal(lifecycle.render(true).sceneActive, true);
  motion.render();
  await Promise.resolve();
  emit("memoryWarning");
  assert.equal(motion.render().reduced, true);
  emit("change","inactive");
  assert.equal(motion.render().paused, true);
  assert.deepEqual(lifecycle.render(true), {glMounted: true, sceneActive: false});
  advance(5000);
  assert.equal(lifecycle.render(true).glMounted, true);
  emit("change","background");
  lifecycle.render(true);
  advance(48);
  assert.equal(lifecycle.render(true).glMounted, false);
  advance(1000);
  emit("change","active");
  assert.deepEqual(motion.render(), {paused:false,reduced:false});
  lifecycle.render(true);
  assert.equal(lifecycle.render(true).sceneActive, true);
  immersive = true;
  assert.equal(motion.render().paused, true);
  immersive = false;
  emit("reduceMotionChanged", true);
  assert.equal(motion.render().reduced, true);
  motion.unmount();

  let draws = 0, presents = 0;
  for (let cycle = 0; cycle < 1000; cycle++) {
    const view = mount(Canvas);
    const gl = { render() { draws++; } };
    const {onCreated} = view.render({onCreated: ({gl}) => {
      const original = gl.render;
      gl.render = () => { original(); presents++; };
    }}).props;
    onCreated({gl});
    gl.render();
    assert.equal(lifecycle.render(false).sceneActive, false);
    view.render({releasing:true});
    gl.render();
    advance(20);
    assert.equal(lifecycle.render(true).glMounted, true);
    view.render({releasing:false});
    gl.render();
    const replacement = {render() {}};
    onCreated({gl: replacement});
    gl.render(); // stale renderer after context replacement
    lifecycle.render(false);
    advance(48);
    assert.equal(lifecycle.render(false).glMounted, false);
    view.unmount();
    lifecycle.render(true);
    advance(500);
    assert.equal(lifecycle.render(true).glMounted, false);
    advance(50);
    assert.equal(lifecycle.render(true).sceneActive, true);
    gl.render(); // stale renderer after remount
    assert.equal(pending.size, 0);
  }
  assert.equal(draws, 2000);
  assert.equal(presents, 2000);
  lifecycle.render(false);
  lifecycle.unmount();
  advance(1000);
  assert.equal(pending.size, 0);
  for (const callbacks of listeners.values()) assert.equal(callbacks.size, 0);

  const broken = mount(Canvas);
  let failures = 0;
  const gl = { render() { failures++; throw Error("injected GL failure"); } };
  broken.render({}).props.onCreated({gl});
  for (let i = 0; i < 100; i++) gl.render();
  assert.equal(failures, 1);
  assert.throws(() => broken.render({}), /injected GL failure/);
  broken.unmount();

  const provider = mount(load("app/context/ThemeContext.tsx").ThemeProvider);
  const theme = provider.render({}).props.value;
  for (let i = 0; i < 100; i++) theme.setThemeById(i % 2 ? "theme:pink" : "theme:mint");
  reply("theme:default");
  await Promise.resolve();
  assert.equal(provider.render({}).props.value.tokens.name, "Pink Dawn");
  theme.setThemeById("theme:glitter");
  assert.equal(provider.render({}).props.value.themeId, "theme:default");
  provider.unmount();
  console.log("PASS 1000 Island lifecycle cycles, stale contexts, frame failure, pressure, motion and delayed theme reads");
}
test().catch(error => { console.error(error); process.exitCode = 1; });
