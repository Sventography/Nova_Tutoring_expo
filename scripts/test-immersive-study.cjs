// node --test scripts/test-immersive-study.cjs
// Exercise the actual route components and immersive hook with synthetic content,
// Android Back and navigation. No network, storage writes or real rewards.
"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { create, act } = require("react-test-renderer");
global.IS_REACT_ACT_ENVIRONMENT = true;

const cards = [{ id: 1, front: "First", back: "One" }, { id: 2, front: "Second", back: "Two" }];
const topics = [{ id: "math", title: "Math", count: 2, cards }];
const noOp = () => {};
const empty = () => ({});
const fixture = async (t, file, segments = ["(tabs)"]) => {
  let tree, warning, navigation, back, immersive;
  const deps = {
    react: React, "react/jsx-runtime": require("react/jsx-runtime"),
    "react-native": {
      Text: "Text", View: "View", Pressable: "Pressable", TextInput: "TextInput", ScrollView: "ScrollView",
      ActivityIndicator: "ActivityIndicator", StyleSheet: { create: s => s },
      Modal: ({ visible, children }) => visible ? children : null,
      Animated: { View: "View", Value: class { interpolate() { return 0; } } },
      FlatList: ({ data, ListHeaderComponent, renderItem }) => React.createElement("list", null,
        ListHeaderComponent, data.map((item, index) =>
          React.cloneElement(renderItem({ item, index }), { key: index }))),
      AppState: { currentState: "active", addEventListener: () => ({ remove: noOp }) },
      DeviceEventEmitter: { emit: noOp },
      Keyboard: { dismiss: noOp }, Platform: { OS: "android" },
      Alert: { alert: (title, text, options) => { warning = { title, text, options }; } },
      BackHandler: { addEventListener: (_, fn) => { back = fn; return { remove: () => { back = null; } }; } },
    },
    "@react-navigation/native": { useIsFocused: () => true },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) },
    "@react-native-async-storage/async-storage": { getItem: async () => null, setItem: async () => {} },
    "@expo/vector-icons": { Ionicons: "icon" },
    "expo-linear-gradient": { LinearGradient: "gradient" },
    PaperFold: { PaperFold: ({ id }) => React.createElement("clue", { testID: `paperfold:${id}` }) },
    "expo-haptics": { selectionAsync: async () => {}, impactAsync: async () => {}, ImpactFeedbackStyle: {} },
    "expo-router": {
      useFocusEffect: fn => React.useEffect(fn, [fn]),
      useRouter: () => ({
        replace: to => { navigation = to; }, canGoBack: () => true, back: () => { navigation = "back"; },
      }),
      useSegments: () => segments,
      useLocalSearchParams: () => ({ topic: "math", title: "Math" }),
    },
    ThemeContext: { useTheme: () => ({ tokens: { id: "theme:default", gradient: ["#000", "#111"] } }) },
    UserContext: { useUser: () => ({ ready: true, session: null }) },
    CollectionsContext: { useCollections: () => ({ ownerKey: "guest", topics }) },
    AchievementsContext: { useAchievements: empty }, IslandContext: { useIsland: empty },
    StudyProgressContext: { useStudyProgress: empty }, ToastContext: { useToast: empty },
    CoinsContext: { useCoins: empty }, usePracticeSession: { usePracticeSession: noOp },
    useLegendaryCompanions: { useLegendaryCompanions: () => ({ chronoExtraMinutes: 0, calculateCoinReward: () => ({ totalCoins: 0 }) }) },
    companionActivity: { emitCompanionStudyContext: noOp },
    useServerBrainteaserEconomy: { useServerBrainteaserEconomy: empty },
    connectivity: { subscribeConnectivity: noOp },
    cards20: { getTwentyCardsById: () => cards },
    flashcards: { getTopics: () => topics, getCardsById: id => id === "math" ? cards : [], toQA: c => c },
    quiz: { buildQuiz: () => cards.map(c => ({ question: c.front, answer: c.back, choices: ["One", "Two"] })) },
    topicTaxonomy: { classifyTopic: empty }, useQuizCoinEconomy: { useQuizCoinEconomy: empty },
    useVerifiedQuizSession: { useVerifiedQuizSession: empty },
    useServerQuizAchievementAttempt: { useServerQuizAchievementAttempt: empty },
    coinCelebration: { createQuizSummary: empty },
  };
  function load(name) {
    const code = fs.readFileSync(path.resolve(__dirname, "..", name), "utf8");
    const { outputText } = ts.transpileModule(code, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } });
    const out = {};
    new Function("exports", "require", outputText)(out, id => deps[id] ?? deps[path.basename(id)] ?? {});
    return out;
  }
  deps.guestWallet = load("app/_lib/guestWallet.ts");
  deps.riddles = load("features/learning/riddles.ts");
  deps.screenChrome = load("app/_lib/screenChrome.ts");
  deps.useImmersiveMode = load("features/immersive/useImmersiveMode.tsx");
  deps.StudyStage = load("features/immersive/StudyStage.tsx");
  const Screen = load("app/(tabs)/" + file + ".tsx").default;
  function Probe() { immersive = deps.useImmersiveMode.useIsImmersive(); return null; }
  await act(async () => {
    tree = create(React.createElement(deps.useImmersiveMode.ImmersiveProvider, null,
      React.createElement(Screen), React.createElement(Probe)));
  });
  t.after(() => act(async () => { tree.unmount(); }));
  return {
    text: () => tree.root.findAllByType("Text").map(n => n.children.join("")).join(" "),
    find: props => tree.root.findByProps(props),
    mode(active) { assert.equal(immersive, active); assert.equal(!!back, active); },
    press: async pattern => {
      const node = tree.root.findAllByType("Pressable").find(n =>
        pattern.test(n.props.accessibilityLabel || n.findAllByType("Text").map(x => x.children.join("")).join(" ")));
      assert.ok(node && !node.props.disabled, "missing active control " + pattern);
      await act(async () => { node.props.onPress(); });
    },
    hardware: () => act(async () => { assert.equal(back(), true); }),
    warning: () => warning, navigation: () => navigation,
  };
};

test("a deck opens, reveals one card, moves forward and resumes after Back", async t => {
  const s = await fixture(t, "flashcards");
  s.mode(false);
  await s.press(/^Study Math/);
  s.mode(true);
  assert.match(s.text(), /1 of 2/);
  assert.doesNotMatch(s.text(), /Second/);
  await s.press(/^Question: First/);
  assert.match(s.text(), /Answer One/);
  assert.equal(s.find({ testID: "paperfold:kitchen" }).props.testID, "paperfold:kitchen");
  await s.press(/^Next card/);
  assert.match(s.text(), /Question Second/);
  await s.hardware();
  s.mode(false);
  await s.press(/^Resume/);
  assert.match(s.text(), /2 of 2/);
  await s.press(/^Done/);
  s.mode(false);
});

test("the riddle answer survives returning to tabs and expanding again", async t => {
  const s = await fixture(t, "brainteasers");
  s.mode(true);
  const input = () => s.find({ accessibilityLabel: "Your answer" }).props;
  await act(async () => { input().onChangeText("lemon"); });
  await s.press(/Show navigation/);
  s.mode(false);
  await s.press(/Enter full screen/);
  s.mode(true);
  assert.equal(input().value, "lemon");
});

test("Collections hides the bars only for the test", async t => {
  const s = await fixture(t, "collections");
  s.mode(false);
  await s.press(/Test This Set/);
  s.mode(true);
  assert.match(s.text(), /Card 1 of 2/);
  await s.press(/Exit test/);
  s.mode(false);
});

for (const nested of [true, false]) test(`quiz shows question first and guards Back (${nested ? "tab" : "root"})`, async t => {
  const s = await fixture(t, "quiz/[topic]", nested ? ["(tabs)", "quiz", "[topic]"] : ["quiz", "[topic]"]);
  s.mode(true);
  assert.match(s.text(), /First.*One.*Two.*Quiz Coins/);
  await s.hardware();
  assert.match(s.warning().text, /progress will be lost/);
  assert.equal(s.navigation(), undefined);
  await s.press(/Back to topics/);
  s.warning().options.find(o => o.text === "Exit").onPress();
  assert.equal(s.navigation(), nested ? "/(tabs)/quiz" : "back");
});


test("Escape belongs to the open dialog, then to the lesson", async t => {
  let keyDown, dialog = true, exits = 0;
  const document = {
    addEventListener: (name, handler) => { if (name === "keydown") keyDown = handler; },
    removeEventListener: (name, handler) => { if (handler === keyDown) keyDown = null; },
    querySelector: selector => dialog && selector.includes("aria-modal") ? {} : null,
  };
  const source = fs.readFileSync(path.resolve(__dirname, "../features/immersive/useImmersiveMode.tsx"), "utf8");
  const code = ts.transpileModule(source, {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  }}).outputText;
  const mod = {};
  const deps = {react: React, "react/jsx-runtime": require("react/jsx-runtime"),
    "react-native": {Platform:{OS:"web"}}, "@react-navigation/native":{useIsFocused:()=>true}};
  new Function("exports","require","document",code)(mod, id => deps[id], document);
  function Lesson() { mod.useImmersiveMode(true, () => exits++); return null; }
  let tree;
  await act(async () => { tree = create(React.createElement(Lesson)); });
  let prevented = false;
  const escape = {key:"Escape", preventDefault(){ prevented = true; }};
  keyDown(escape);
  assert.equal(exits,0);
  assert.equal(prevented,false);
  dialog=false;
  keyDown({...escape, repeat:true});
  assert.equal(exits,0);
  keyDown(escape);
  assert.equal(exits,1);
  assert.equal(prevented,true);
  await act(async () => { tree.unmount(); });
  assert.equal(keyDown,null);
});
