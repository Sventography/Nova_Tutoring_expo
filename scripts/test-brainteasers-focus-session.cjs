// Exercise the real screens with local React fixtures. No backend or wallet calls.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const ts = require("typescript");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const root = process.env.NOVA_TEST_ROOT || path.join(__dirname, "..");
const brainteasers = "app/(tabs)/brainteasers.tsx";
const focusSession = "app/focus-practice-session.tsx";
const owner = { user: { id: "fixture-owner" } };
const noop = () => {};
const status = {
  dayKey: "fixture-day",
  question0: "Fixture riddle one",
  question1: "Fixture riddle two",
  answeredCount: 0,
  slot0Answered: false,
  slot1Answered: false,
  slot0Correct: false,
  slot1Correct: false,
  achievementIds: [],
};

function makeMistake(index) {
  return {
    id: String(index),
    topicId: "fixture-topic",
    topicTitle: "Fixture topic",
    question: "Practice question " + index,
    correctAnswer: "Right " + index,
    lastChosenAnswer: "Wrong " + index,
    choices: ["Right " + index, "Wrong " + index],
    missCount: 1,
    correctAfterMissCount: 0,
  };
}

function fixture() {
  const f = {
    online: true,
    done: false,
    status,
    attempted: [],
    correct: [],
    missed: [],
    routes: [],
    mistakes: [1, 2, 3].map(makeMistake),
    timers: [],
  };
  const native = Object.fromEntries(
    ["View", "Text", "TextInput", "Pressable", "ScrollView", "ActivityIndicator"].map(name => [name, name])
  );
  native.Alert = { alert: noop };
  native.StyleSheet = { create: styles => styles };

  const engine = {
    serverBacked: true,
    loadStatus: async () => f.status,
    submitAnswer: async data => {
      f.attempted.push(data);
      if (f.rejectSubmission) throw Error("Fixture response lost");
      return {
        ...status,
        answeredCount: 1,
        slot0Answered: true,
        slot0Correct: true,
        newlySubmitted: false,
      };
    },
  };

  const dependencies = {
    react: React,
    "react/jsx-runtime": require("react/jsx-runtime"),
    "react-native": native,
    "expo-linear-gradient": { LinearGradient: "Gradient" },
    "@expo/vector-icons": { Ionicons: "Icon" },
    "@react-native-async-storage/async-storage": {
      getItem: async key => key.endsWith(":done") && f.done ? "1" : null,
      setItem: async () => { throw Error("Unexpected storage write"); },
    },
    "expo-router": {
      useFocusEffect: callback => React.useEffect(callback, [callback]),
      useLocalSearchParams: () => ({ topicId: "fixture-topic", title: "Fixture topic" }),
      useRouter: () => ({
        canGoBack: () => false,
        back: () => f.routes.push("back"),
        replace: route => f.routes.push(route),
      }),
    },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 0 }) },
  };
  const projectModules = {
    ThemeContext: { useTheme: () => ({ tokens: { gradient: ["#000", "#111"] } }) },
    UserContext: { useUser: () => ({ ready: true, supabaseUserId: owner.user.id, session: owner }) },
    CoinsContext: { useCoins: () => ({ addCoins: () => { throw Error("Unexpected coin award"); } }) },
    ToastContext: { useToast: () => ({ show: noop, success: noop }) },
    IslandContext: { useIsland: () => ({}) },
    AchievementsContext: { useAchievements: () => ({}) },
    useLegendaryCompanions: { useLegendaryCompanions: () => ({ calculateCoinReward: noop }) },
    useServerBrainteaserEconomy: { useServerBrainteaserEconomy: () => engine },
    "achievements-api": { brainteaserSolved: noop, awardCoins: noop },
    deviceCache: { contentCacheKey: noop, ttlUntilLocalMidnight: noop, readContent: async () => null, writeContent: async () => {} },
    connectivity: {
      isOnline: () => f.online,
      subscribeConnectivity: () => noop,
      noteTransportFailure: noop,
      noteTransportSuccess: noop,
    },
    activityStore: { recordPractice: async () => {} },
    companionActivity: { emitCompanionActivity: noop },
    screenChrome: { BACK_TAP_TARGET: 48, topSafePadding: top => top },
    focusPracticeInsights: { getFocusMistakesForTopic: async () => f.mistakes },
    flashcards: { getCardsById: () => [], toQA: value => value },
    quiz: { buildQuiz: () => f.fallback || [] },
    focusPractice: {
      recordFocusCorrect: async (...args) => f.correct.push(args),
      recordFocusMistake: async (...args) => f.missed.push(args),
    },
  };

  f.mount = async file => {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    });
    const mod = { exports: {} };
    new Function("require", "module", "exports", "fetch", "setTimeout", outputText)(
      name => {
        const dependency = dependencies[name] || projectModules[path.basename(name)];
        assert.ok(dependency, "Unexpected dependency " + name);
        return dependency;
      },
      mod,
      mod.exports,
      () => { throw Error("Network forbidden in screen fixture"); },
      (fn, delay) => f.timers.push({ fn, delay })
    );
    await act(async () => { f.tree = create(React.createElement(mod.exports.default)); });
  };

  f.text = () => f.tree.root.findAllByType("Text")
    .map(node => node.children.filter(child => typeof child === "string").join(""))
    .join("\n");
  f.button = label => f.tree.root.findAllByType("Pressable")
    .find(node => node.findAllByType("Text").some(text => text.children.join("") === label));
  f.input = () => f.tree.root.findByType("TextInput");
  f.type = value => act(async () => f.input().props.onChangeText(value));
  f.tap = label => act(async () => f.button(label).props.onPress());
  f.close = () => act(async () => f.tree.unmount());
  return f;
}

test("brainteasers shows one remaining after the first verified answer", async () => {
  const f = fixture();
  await f.mount(brainteasers);
  try {
    await f.type("guess");
    await act(async () => f.input().props.onSubmitEditing());
    assert.equal(f.attempted.length, 1);
    assert.match(f.text(), /\b1 left today\b/);
    assert.match(f.text(), /1 of 2 answered/);
  } finally {
    await f.close();
  }
});

test("brainteasers restores completion without showing a question from an exhausted day", async () => {
  const f = fixture();
  f.done = true;
  await f.mount(brainteasers);
  try {
    assert.match(f.text(), /completed today’s riddles/);
    assert.match(f.text(), /2 of 2 answered/);
    assert.equal(f.tree.root.findAllByType("TextInput").length, 0);
  } finally {
    await f.close();
  }
});

test("brainteasers keyboard Done cannot submit a blank or whitespace answer", async () => {
  const f = fixture();
  await f.mount(brainteasers);
  try {
    await f.type("   ");
    await act(async () => f.input().props.onSubmitEditing());
    assert.equal(f.attempted.length, 0);
    assert.equal(f.button("Submit answer").props.disabled, true);
    assert.equal(f.input().props.accessibilityLabel, "Your riddle answer");
    assert.equal(f.tree.root.findByType("ScrollView").props.keyboardShouldPersistTaps, "handled");
  } finally {
    await f.close();
  }
});

test("brainteasers preserves a typed answer on offline and unconfirmed submissions", async () => {
  const f = fixture();
  await f.mount(brainteasers);
  try {
    await f.type("fixture draft");
    f.online = false;
    await f.tap("Submit answer");
    assert.equal(f.attempted.length, 0);
    assert.match(f.text(), /Reconnect, then submit your answer again/);
    assert.equal(f.input().props.value, "fixture draft");

    f.online = true;
    f.rejectSubmission = true;
    await f.tap("Submit answer");
    assert.equal(f.attempted.length, 1);
    assert.match(f.text(), /couldn’t confirm your answer/);
    assert.equal(f.input().props.value, "fixture draft");
    assert.equal(f.button("Submit answer").props.disabled, false);
  } finally {
    await f.close();
  }
});

test("focus session same-render answer and next taps each count once", async () => {
  const f = fixture();
  await f.mount(focusSession);
  try {
    const right = f.button("Right 1").props.onPress;
    const wrong = f.button("Wrong 1").props.onPress;
    await act(async () => { right(); right(); wrong(); });
    assert.equal(f.correct.length, 1);
    assert.equal(f.correct[0][1], owner.user.id);
    assert.equal(f.missed.length, 0);
    const next = f.button("Next Question").props.onPress;
    await act(async () => { next(); next(); });
    assert.match(f.text(), /Practice question 2/);
    assert.doesNotMatch(f.text(), /Practice question 3/);

    await f.tap("Right 2");
    await f.tap("Next Question");
    await f.tap("Right 3");
    await f.tap("Finish Practice");
    assert.match(f.text(), /3 \/ 3 correct/);
  } finally {
    await f.close();
  }
});

test("focus session direct-entry Back from results reuses the overview fallback", async () => {
  const f = fixture();
  f.mistakes = [makeMistake(1)];
  await f.mount(focusSession);
  try {
    await f.tap("Right 1");
    await f.tap("Finish Practice");
    await f.tap("Back to Focus Practice");
    assert.deepEqual(f.routes, ["/focus-practice"]);
  } finally {
    await f.close();
  }
});

test("focus session labels fallback practice and exposes selected choice and progress", async () => {
  const f = fixture();
  f.mistakes = [];
  f.fallback = [{ question: "From a card", answer: "Right", choices: ["Right", "Wrong"] }];
  await f.mount(focusSession);
  try {
    assert.match(f.text(), /Practice from topic cards/);
    const progress = () => f.tree.root.findByProps({ accessibilityRole: "progressbar" });
    assert.equal(progress().props.accessibilityValue.now, 0);
    await f.tap("Wrong");
    assert.equal(f.missed.length, 1);
    assert.equal(progress().props.accessibilityValue.now, 1);
    assert.deepEqual(f.button("Wrong").props.accessibilityState, { selected: true, disabled: true });
  } finally {
    await f.close();
  }
});
