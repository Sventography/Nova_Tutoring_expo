// Offline lesson rendering and permissions checks. Native gestures and live
// feedback still need a device and staging server respectively.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, mocks = {}) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
  });
  const result = {};
  const lookup = key => {
    assert.ok(Object.hasOwn(mocks, key), "Missing mock for " + key);
    return mocks[key];
  };
  new Function("require", "exports", outputText)(lookup, result);
  return result;
}

const model = load("app/_lib/discoveryModel.ts");
const examples = load("app/_lib/discoveryExamples.ts");
const labs = load("app/_lib/discoveryLabs.ts");
const care = load("app/_lib/discoveryCareNote.ts");
const writing = load("app/_lib/discoveryWriting.ts");
const tokens = { id: "theme:default", bg: "#123", text: "#FFF", cardText: "#EEE" };
const basic = ({ children }) => React.createElement("span", {}, children);
const rn = {
  Text: basic, View: basic, Pressable: basic, TextInput: () => "Text input",
  StyleSheet: { create: s => s }, Platform: { OS: "ios" },
  PanResponder: { create: () => ({ panHandlers: {} }) },
};
const shared = {
  react: { ...React, default: React },
  "react-native": rn,
  "react-native-svg": new Proxy({}, { get: () => basic }),
  "../context/ThemeContext": { useTheme: () => ({ tokens }) },
  "../_lib/discoveryExamples": examples,
  "../_lib/discoveryLabs": labs,
};
const shadow = load("app/components/ShadowLab.tsx", shared);
const compare = load("app/components/DiscoveryCompare.tsx", shared);
let credits = 0;
const steps = load("app/components/DiscoverySteps.tsx", {
  ...shared,
  "../context/UserContext": { useUser: () => ({ session: null }) },
  "../_lib/discoveryModel": model,
  "../_lib/discoveryWriting": writing,
  "../_lib/discoveryCareNote": care,
  "../_lib/discoveryFeedback": {},
  "../../features/discover/useLessonReward": { useLessonReward: () => ({ claimLesson: () => credits++, rewardsEnabled: false }) },
  "../../features/immersive/AreaChallenge": { AreaChallenge: () => "Squares" },
  "./DiscoveryPractice": { default: () => "Optional practice" },
  "./DiscoveryCompare": compare,
  "./ShadowLab": shadow,
  "./LessonScenes": { LessonScene: () => "Lesson artwork" },
});
function render(discovery, startAt) {
  return renderToStaticMarkup(React.createElement(steps.DiscoverySteps, {
    discovery, startAt, tokens, handsOn: "Specialized lab",
  })).replace(/<[^>]+>/g, "");
}

let pairs = 0;
for (const lesson of model.DISCOVERIES) {
  const pair = examples.exampleFor(lesson.id);
  assert.notEqual(Boolean(pair), steps.discoveryHasHandsOn(lesson.id), lesson.id);
  if (pair) {
    pairs++;
    assert.equal(pair.length, 2);
    assert.notEqual(pair[0][0], pair[1][0]);
    assert.notEqual(pair[0][2], pair[1][2]);
    for (const scene of pair) assert.ok(scene.every(value => value.trim()));
  }
  const first = render(lesson, 0);
  assert.ok(first.includes("Step 1 of "));
  assert.doesNotMatch(first, /Complete lesson|Text input/);
  const explanation = render(lesson, 1);
  assert.doesNotMatch(explanation, /Complete lesson/);
  const last = render(lesson, lesson.id === "science-shadow" ? 3 : 2);
  assert.match(last, /Complete lesson.*Optional practice/);
  assert.doesNotMatch(last, /Text input/);
  if (pair) assert.match(last, /Switch between the examples/);
}
assert.equal(credits, 0);
const bunny = model.discoveryForId("science-shadow");
assert.match(render(bunny, 2), /Step 3 of 4.*Text input.*Skip to experiment/);
assert.doesNotMatch(render(bunny, 2), /Complete lesson/);
assert.match(render(bunny, 3), /Step 4 of 4.*Toward lamp.*Toward wall/);
assert.notEqual(labs.mountainPalette(0).far, labs.mountainPalette(3).far);
console.log("Rendered " + pairs + " comparison lessons and " + (model.DISCOVERIES.length - pairs) + " dedicated lesson shells.");

async function checkFeedback() {
  const draft = "The shadow will get bigger";
  const identity = { id: "sample", token: "test" };
  let allowed = false, pending = false, posts = 0, status = 200;
  const privacy = {
    ASK_DISCLOSURE: "ask-openai-v1",
    AskPrivacyError: class extends Error {},
    readAskPreference: async () => allowed,
  };
  const { requestNovaTake } = load("app/_lib/discoveryFeedback.ts", {
    "@react-native-async-storage/async-storage": { default: { getItem: async () => pending ? "1" : null } },
    "./askPrivacy": privacy, "./discoveryWriting": writing, "../utils/ask": { BACKEND_URL: "https://example.invalid" },
  });
  const ask = (who = identity, controller = new AbortController()) =>
    requestNovaTake(draft, bunny, who, { acknowledged: false, shown: false, signalSeen: "", scoreSeen: 0 }, controller);
  const original = global.fetch;
  const preview = process.env.EXPO_PUBLIC_ISOLATED_PREVIEW;
  try {
    process.env.EXPO_PUBLIC_ISOLATED_PREVIEW = "false";
    global.fetch = async (url, options) => {
      posts++;
      assert.match(url, /\/api\/discovery\/feedback$/);
      assert.equal(options.headers["X-Nova-AI-Disclosure"], privacy.ASK_DISCLOSURE);
      assert.equal(JSON.parse(options.body).draft, draft);
      if (status === 0) throw Error("offline");
      return { ok: status === 200, status, json: async () => ({ feedback: "Try moving the cutout." }) };
    };
    assert.match((await ask(null)).message, /Sign in/);
    assert.match((await ask()).message, /permission/);
    allowed = true;
    pending = true;
    assert.match((await ask()).message, /permission/);
    pending = false;
    const stop = new AbortController();
    stop.abort();
    await ask(identity, stop);
    assert.equal(posts, 0);
    assert.equal((await ask()).message, "Try moving the cutout.");
    status = 404;
    const missing = await ask();
    const local = writing.writingFeedback(draft, bunny);
    assert.equal(missing.message, (local.praise + " " + local.suggestion).trim());
    assert.equal(missing.careNote, "");
    status = 0;
    assert.match((await ask()).message, /Reconnect.*draft is still here/);
    status = 429;
    assert.match((await ask()).message, /limit/);
    assert.equal(posts, 4);
  } finally {
    global.fetch = original;
    if (preview === undefined) delete process.env.EXPO_PUBLIC_ISOLATED_PREVIEW;
    else process.env.EXPO_PUBLIC_ISOLATED_PREVIEW = preview;
  }
  console.log("Discovery consent, withdrawal, cancellation, online, offline, limits and missing route checks passed.");
}
checkFeedback().catch(error => { console.error(error); process.exitCode = 1; });
