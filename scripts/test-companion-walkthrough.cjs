// Isolated gesture callbacks and account storage. No device, network, or real profile.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const app = path.resolve(__dirname, "../app");
const queue = () => new Promise(resolve => setImmediate(resolve));
const records = new Map();
let owner = "alpha";
let gestures = {};
const storage = {
  getItem: async key => records.get(key) ?? null,
  setItem: async (key, value) => records.set(key, value),
  removeItem: async key => records.delete(key),
};
const Gesture = { Race: (...parts) => parts };
for (const name of ["Pinch", "Pan", "LongPress", "Tap"]) {
  Gesture[name] = () => {
    const gesture = {};
    const calls = gestures[name] = {};
    for (const method of ["onBegin", "onStart", "onUpdate", "onEnd", "maxPointers",
      "minDistance", "maxDistance", "maxDuration", "minDuration"]) {
      gesture[method] = arg => { calls[method] = arg; return gesture; };
    }
    return gesture;
  };
}
const jsx = (type, props) => ({ type, props });
const mocks = {
  react: {
    createContext: () => ({ Provider: "Provider" }),
    useEffect: fn => fn(), useLayoutEffect: fn => fn(),
    useCallback: fn => fn, useMemo: fn => fn(),
    useRef: current => ({ current }),
    useState: initial => [typeof initial === "function" ? initial() : initial, () => {}],
  },
  "react/jsx-runtime": { jsx, jsxs: jsx },
  "react-native": {
    useWindowDimensions: () => ({width: 390, height: 844}),
    Platform: { OS: "ios" }, StyleSheet: { create: obj => obj },
    AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({}) },
    Keyboard: { addListener: () => ({}) },
  },
  "react-native-safe-area-context": { useSafeAreaInsets: () => ({top: 34, left: 0, right: 0, bottom: 34}) },
  "react-native-gesture-handler": { Gesture },
  "react-native-reanimated": {
    default: { View: "Animated.View" }, useAnimatedStyle: fn => fn,
    useSharedValue: value => ({value}), runOnJS: fn => fn,
    withTiming: value => value, withSpring: value => value,
  },
  "@react-native-async-storage/async-storage": { default: storage },
  "./UserContext": { useUser: () => ({supabaseUserId: owner, ready: true}) },
  "./PurchasesContext": { usePurchases: () => ({ purchases: {} }) },
  "../../../components/islandFiber": {}, three: {},
};
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: file, reportDiagnostics: true, compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    },
  });
  assert.deepEqual(diagnostics, []);
  const exports = {};
  cache.set(file, exports);
  new Function("exports", "require", outputText)(exports, id => {
    if (id in mocks) return mocks[id];
    if (id.endsWith(".png")) return 1;
    assert.ok(id.startsWith("."), "Unexpected import: " + id);
    return load(path.resolve(path.dirname(file), id + ".ts"));
  });
  return exports;
}

async function run() {
  const { CompanionProvider } = load(path.join(app, "context/CompanionContext.tsx"));
  const { COMPANIONS } = load(path.join(app, "_lib/companionsCatalog.ts"));
  const { getFriendshipProgress, getIslandKeepsakeForCompanion, getIslandResidentForCompanion } =
    load(path.join(app, "_lib/commonCompanionFriendship.ts"));
  const { bondActionFor } = load(path.join(app, "_lib/companionBond.ts"));
  const { satelliteLevel, LEGENDARY_ISLAND_INFO } =
    load(path.join(app, "components/island3d/LegendarySatelliteIslands.tsx"));
  let profile = CompanionProvider({}).props.value;
  for (const buddy of COMPANIONS) {
    const tap = await profile.recordCompanionInteraction(buddy.canonId, "tap");
    const hold = await profile.recordCompanionInteraction(buddy.id, "pet");
    assert.equal(tap.points, 1);
    assert.equal(hold.points, 4);
    assert.equal(getFriendshipProgress(hold.points).progress, 0.5);
    await profile.recordCompanionInteraction(buddy.id, "pet");
    const level = await profile.recordCompanionInteraction(buddy.id, "tap");
    assert.ok(level.leveledUp);
    assert.equal(level.level, 2);
    const more = await Promise.all(Array.from({ length: 40 }, () =>
      profile.recordCompanionInteraction(buddy.id, "tap")));
    assert.equal(more.reduce((sum, entry) => sum + entry.awardedPoints, 0), 2);
    assert.ok(more.at(-1).dailyCapReached);
    if (buddy.role === "cosmetic") {
      assert.equal(bondActionFor(buddy.canonId, 6)?.companionId, buddy.id);
      assert.ok(getIslandKeepsakeForCompanion(buddy.id, 40));
      assert.ok(getIslandResidentForCompanion(buddy.id, 120));
    } else {
      assert.equal(bondActionFor(buddy.canonId, 6), null);
    }
  }
  const saved = JSON.parse(records.get("@nova/companion.friendship.v1/alpha"));
  for (const id of Object.keys(LEGENDARY_ISLAND_INFO)) assert.equal(satelliteLevel(id, saved), 2);
  assert.equal((await profile.recordCompanionInteraction("unknown", "tap")).awardedPoints, 0);
  profile = CompanionProvider({}).props.value;
  assert.equal((await profile.recordCompanionInteraction("companion:mecha-owl", "tap")).points, 10);
  owner = "beta";
  profile = CompanionProvider({}).props.value;
  assert.equal((await profile.recordCompanionInteraction("companion:mecha_owl", "tap")).points, 1);

  const dock = load(path.join(app, "components/CompanionDock.tsx")).default;
  let controls, taps = 0, holds = 0;
  const mount = async ownerKey => {
    const tree = dock({
      baseWidth: 88, baseHeight: 132, topInset: 80, bottomExtra: 78, ownerKey,
      onTap: () => taps++, onLongPress: () => holds++,
      renderBadge: handlers => { controls = handlers; return null; },
    });
    await queue();
    const transform = tree.props.children[0].props.style.at(-1);
    return () => Object.assign({}, ...transform().transform);
  };
  const key = "@nova/companion.place.v1/alpha//ask";
  records.set(key, JSON.stringify({nx: 0.5, ny: 0.5, scale: 1}));
  let position = await mount("alpha");
  const start = position();
  gestures.Pan.onBegin();
  gestures.Pan.onUpdate({ translationX: 24, translationY: -34 });
  gestures.Pan.onEnd();
  const moved = position();
  assert.equal(moved.translateX, start.translateX + 24);
  assert.equal(moved.translateY, start.translateY - 34);
  for (let i = 0; i < 3; i++) {
    position = await mount("alpha");
    assert.deepEqual(position(), moved);
  }
  gestures.Pinch.onBegin();
  gestures.Pinch.onUpdate({ scale: 1.35 });
  gestures.Pinch.onEnd();
  assert.equal((await mount("alpha"))().scale, 1.35);
  assert.equal(taps + holds, 0);
  assert.equal(gestures.Tap.maxDistance, 14);
  assert.ok(gestures.Pan.minDistance > gestures.Tap.maxDistance);
  assert.ok(gestures.Pan.minDistance > gestures.LongPress.maxDistance);
  assert.equal(gestures.LongPress.minDuration, 480);
  gestures.Tap.onEnd({}, false);
  gestures.Tap.onEnd({}, true);
  gestures.LongPress.onStart();
  assert.equal(taps, 1);
  assert.equal(holds, 1);
  controls.resize(-0.2);
  assert.ok(Math.abs(JSON.parse(records.get(key)).scale - 1.15) < 0.00001);
  assert.equal((await mount("beta"))().scale, 1);
  await mount("alpha");
  controls.reset();
  assert.equal(records.has(key), false);
  console.log("Companion gestures, persistence, caps and Island progression passed for " + COMPANIONS.length + " companions");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
