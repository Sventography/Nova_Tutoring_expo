// Run actual screen entry points and handlers with isolated storage and timers.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { create, act } = require("react-test-renderer");
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const noop = () => {};
const tokens = { gradient: ["#000", "#111"], accent: "#77e5ff" };
const insets = { top: 59, bottom: 34, left: 0, right: 0 };
const jsx = require("react/jsx-runtime");
const native = {
  View: "View", Text: "Text", ScrollView: "ScrollView", Pressable: "Pressable",
  Image: "Image", ActivityIndicator: "ActivityIndicator",
  StyleSheet: { create: value => value, absoluteFillObject: {} },
  Platform: { OS: "web" },
  Animated: { View: "AnimatedView", Value: class { setValue() {} stopAnimation() {} interpolate() { return 0; } } },
  AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: noop }) },
  useWindowDimensions: () => ({ width: 320, height: 568 }),
};

function compile(source, scope) {
  const code = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  new Function("module", "exports", ...Object.keys(scope), code)(module, module.exports, ...Object.values(scope));
  return module.exports;
}

function screen(file, user, extras = {}) {
  const deps = {
    react: React, "react/jsx-runtime": jsx, "react-native": native,
    "expo-linear-gradient": { LinearGradient: "Gradient" },
    "expo-router": { useRouter: () => ({ push: noop }), Redirect: "Redirect" },
    "react-native-safe-area-context": { useSafeAreaInsets: () => insets },
    UserContext: { useUser: () => user }, ThemeContext: { useTheme: () => ({ tokens }) },
    useAuthAlert: { useAuthAlert: () => ({ alert: noop, feedback: null }) },
    ask: { BACKEND_URL: "https://fixture.invalid" },
    ...extras.deps,
  };
  return compile(read(file), {
    process: { env: {} }, console, ...extras.globals,
    require: id => deps[id] || deps[path.basename(id)] || (id.endsWith(".png") ? 1 : {}),
  }).default;
}

function syntax() {
  return ts.createSourceFile("ask.tsx", read("app/(tabs)/ask.tsx"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function sourceNode(match) {
  const source = syntax(); let found;
  function visit(node) { if (match(node, source)) found = node; ts.forEachChild(node, visit); }
  visit(source); assert.ok(found); return found.getText(source);
}
function callback(name) {
  const declaration = sourceNode(n => ts.isVariableDeclaration(n) && n.name.getText() === name && n.initializer);
  const file = ts.createSourceFile("callback.ts", declaration, ts.ScriptTarget.Latest, true);
  let argument;
  function visit(n) {
    if (ts.isCallExpression(n) && n.expression.getText(file) === "useCallback") argument = n.arguments[0].getText(file);
    ts.forEachChild(n, visit);
  }
  visit(file); assert.ok(argument); return argument;
}

async function askFailure(changesOwner) {
  const state = { error: null, busy: false, messages: [] };
  const ref = current => ({ current });
  const scope = {
    input: "Explain the moon", transcriptLoaded: true, eraseState: "idle",
    voiceStarting: ref(false), sendLock: ref(false), heldVoiceRef: ref(null), recordingRef: ref(null),
    accountId: "A", accountToken: "A-token", currentAccount: ref("A"), archiveChallenge: ref(null),
    deleteRecordingFile: noop, setVoiceRetryReady: noop, setUnansweredVoice: noop,
    setLoading: value => { state.busy = value; }, setError: value => { state.error = value; }, setErrorCode: noop,
    stopSpeaking: noop, setSpeaking: noop, setInput: noop, setMessages: update => { state.messages = update(state.messages); },
    answerFromJournal: async () => false, blockLiveTutoring: async () => false,
    aiLimitReached: false, isOnline: () => true, activePersonality: "encouraging",
    callAskApi: async () => {
      if (changesOwner) scope.currentAccount.current = "B";
      throw new Error("Network request failed: secret internal provider details");
    },
  };
  const formatter = sourceNode(n => ts.isFunctionDeclaration(n) && n.name?.text === "askErrorText");
  const send = compile(formatter + "\nmodule.exports = " + callback("send"), scope);
  await send();
  assert.equal(scope.sendLock.current, false);
  assert.equal(state.messages.length, 1);
  if (changesOwner) assert.equal(state.error, null, "late owner A failures cannot change owner B feedback");
  else {
    assert.match(state.error, /could not connect/i);
    assert.doesNotMatch(state.error, /provider|secret|Network request failed/);
    assert.equal(state.busy, false);
  }
}

async function main() {
  for (const [file, label] of [["app/(tabs)/ask.tsx", "Loading Ask"], ["app/(tabs)/account.tsx", "Loading Account"]]) {
    const Screen = screen(file, { ready: false, session: null }); let tree;
    await act(async () => { tree = create(React.createElement(Screen)); });
    assert.equal(tree.root.findByProps({ accessibilityLabel: label }).props.color, tokens.accent);
    assert.equal(tree.root.findAllByType("ScrollView").length, 0, "account details stay gated while identity restores");
    await act(async () => tree.unmount());
  }

  const timers = new Map(); let timerId = 0;
  const setTimeout = (fn, delay) => { const id = ++timerId; timers.set(id, { fn, delay }); return id; };
  const clearTimeout = id => timers.delete(id);
  const Home = screen("app/index.tsx", { ready: true, isLoggedIn: true }, {
    deps: {
      "@react-native-async-storage/async-storage": { getItem: async () => "1", removeItem: async () => {} },
      IslandContext: { useIsland: (() => { const value = { ready: true, grantDailyLoginXpIfNeeded: async () => true }; return () => value; })() },
      StreakContext: { useStreak: (() => { const value = { loaded: true, markToday: async () => ({ awarded: true, streakDays: 2, coinsAwarded: 2, nextCoins: 3 }) }; return () => value; })() },
    }, globals: { setTimeout, clearTimeout },
  });
  let tree;
  await act(async () => { tree = create(React.createElement(Home)); });
  assert.equal(tree.root.findByType("ScrollView").props.contentContainerStyle.flexGrow, 1);
  const buttons = tree.root.findAllByType("Pressable").filter(n => n.props.onPress);
  assert.equal(buttons.length, 2);
  assert.ok(buttons.every(n => n.props.accessibilityRole === "button"));
  assert.ok(buttons.every(n => n.props.style({ pressed: true })[1].opacity < 1));
  const json = tree.toJSON();
  assert.equal(json.props.style[1].paddingTop, 59);
  assert.equal(json.props.style[1].paddingBottom, 34);
  assert.ok([...timers.values()].some(t => t.delay === 5200));
  await act(async () => tree.unmount());
  assert.equal(timers.size, 0, "startup reward toast releases its timer on unmount");

  const effectCall = sourceNode(n => ts.isCallExpression(n) && n.expression.getText() === "useEffect" && n.arguments[0]?.getText().includes('const showEvent = Platform.OS'));
  const listeners = new Map(); let removed = 0;
  const scope = { Platform: { OS: "ios" },
    Keyboard: { addListener: (event, fn) => { listeners.set(event, fn); return { remove: () => { removed++; listeners.delete(event); } }; } },
    setKeyboardOpen: noop, setChromeOpen: noop, listRef: { current: { scrollToEnd: noop } }, setTimeout, clearTimeout,
    useEffect: fn => fn(),
  };
  const cleanup = compile("module.exports = " + effectCall, scope);
  listeners.get("keyboardWillShow")(); listeners.get("keyboardWillShow")();
  assert.equal(timers.size, 1, "rapid keyboard opens coalesce pending scroll timers");
  cleanup(); assert.equal(timers.size, 0); assert.equal(removed, 2);

  const bottom = sourceNode(n => ts.isPropertyAssignment(n) && n.name.getText() === "paddingBottom" && n.initializer.getText().includes("keyboardOpen ? 8"));
  const padding = new Function("keyboardOpen", "insets", "return ({" + bottom + "}).paddingBottom;");
  assert.equal(padding(false, insets), 34); assert.equal(padding(true, insets), 8);
  await askFailure(false); await askFailure(true);
  console.log("PASS: themed loading gates, scrollable safe-area startup, timer cleanup, composer insets and private owner-scoped Ask errors.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
