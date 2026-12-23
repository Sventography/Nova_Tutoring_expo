"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relative) {
  const source = fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function("exports", "module", js)(mod.exports, mod);
  return mod.exports;
}

const { topSafePadding, BACK_TAP_TARGET, TOP_CONTROL_GAP } = load("app/_lib/screenChrome.ts");
const ISLAND = 59;

assert.equal(BACK_TAP_TARGET, 44);
assert.equal(topSafePadding(ISLAND, 18), ISLAND + TOP_CONTROL_GAP);
assert.ok(topSafePadding(ISLAND, 18) > ISLAND, "content starts below a Dynamic Island inset");
assert.equal(topSafePadding(0, 18), 18);
assert.equal(topSafePadding(-4, 18), 18);
assert.equal(topSafePadding(Number.NaN, 12), 12);

const root = path.join(__dirname, "..");
function source(relative) {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

const pushed = [
  "app/review.tsx",
  "app/expeditions.tsx",
  "app/focus-practice.tsx",
  "app/focus-practice-session.tsx",
  "app/night-studio.tsx",
  "app/parent-corner.tsx",
  "app/archive.tsx",
  "app/archive-field-notes.tsx",
  "app/interest-garden.tsx",
  "app/collector/index.tsx",
  "app/(onboarding)/tutorial.tsx",
  "app/sign-in.tsx",
  "app/topics/[id].tsx",
  "app/(tabs)/quiz/[topic].tsx",
];

for (const file of pushed) {
  const text = source(file);
  assert.ok(text.includes("topSafePadding"), file + " clears the top safe area");
  assert.ok(text.includes("useSafeAreaInsets"), file + " reads safe-area insets");
  assert.ok(text.includes("BACK_TAP_TARGET"), file + " keeps a 44pt control");
}

const layout = source("app/_layout.tsx");
assert.match(layout, /<Stack/);
assert.match(layout, /gestureEnabled:\s*true/);
assert.match(layout, /fullScreenGestureEnabled:\s*true/);
assert.match(layout, /name="\(tabs\)" options=\{\{ gestureEnabled: false \}\}/);
assert.match(layout, /headerShown:\s*false/);
assert.doesNotMatch(layout, /<Slot\s*\/>/);

const parentCorner = source("app/parent-corner.tsx");
assert.match(parentCorner, /accessibilityLabel="Back"/);
assert.match(parentCorner, /router\.canGoBack\(\) \? router\.back\(\) : router\.replace\("\/\(tabs\)\/account"\)/);
assert.ok(parentCorner.indexOf("‹ Back") < parentCorner.indexOf("<ScrollView"));

const collector = source("app/collector/index.tsx");
assert.match(collector, /accessibilityLabel="Back"/);
assert.match(collector, /‹ Back/);

const quiz = source("app/(tabs)/quiz/[topic].tsx");
assert.match(quiz, /useSegments\(\) as readonly string\[\]\)\.includes\("\(tabs\)"\)/);
assert.match(quiz, /router\.canGoBack\(\) \? router\.back\(\) : router\.replace\("\/\(tabs\)\/quiz"\)/);

const discover = source("app/(tabs)/discover.tsx");
const labs = source("app/components/DiscoveryLabs.tsx");
const tabs = source("app/(tabs)/_layout.tsx");
assert.ok(discover.includes("<DiscoverySteps"));
assert.ok(discover.includes("<DiscoveryLabs"));
assert.ok(labs.includes("LightingLab"));
assert.ok(!source("app/components/DiscoverySteps.tsx").includes("headerShown"));
assert.ok(!source("features/lightingLab/LightingLab.tsx").includes("headerShown"));
assert.ok(tabs.includes("useSafeAreaInsets"));
assert.ok(tabs.includes("headerHeight"));
assert.match(tabs, /paddingTop:\s*immersive\s*\?\s*0\s*:\s*headerHeight/);
assert.ok(tabs.includes('display: immersive ? "none" : "flex"'));
assert.ok(tabs.includes('immersive ? null : <ScrollableTabBar'));
assert.ok(layout.includes('<ImmersiveProvider>'));
assert.ok(discover.includes('<StudyStage'));

for (const file of ["app/daily-quests.tsx", "app/events.tsx", "app/reset-password.tsx", "app/change-email.tsx", "app/change-username.tsx", "app/confirm-email.tsx"]) {
  const text = source(file);
  assert.ok(
    text.includes("useSafeAreaInsets") || text.includes("<SafeAreaView"),
    file + " already respects the safe area"
  );
}

const island = source("app/(tabs)/island.tsx");
assert.match(island, /Platform\.OS === "web"[\s\S]*This browser couldn’t start WebGL/);
assert.match(island, /3D graphics couldn’t start on this device/);
const webCopy = island.split('Platform.OS === "web"')[1].split(":")[0];
assert.equal(webCopy.includes("3D graphics couldn’t start on this device"), false);

console.log("PASS: top safe padding, 44pt back targets, and swipe-back stack.");
