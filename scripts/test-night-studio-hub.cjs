"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

function load(relative, imports = {}) {
  const filename = path.join(root, relative);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
  }).outputText;
  const exports = {};
  new Function("exports", "require", output)(exports, (name) => {
    if (Object.hasOwn(imports, name)) return imports[name];
    if (name.startsWith("./") || name.startsWith("../")) {
      const resolved = path.resolve(path.dirname(filename), name);
      const next = fs.existsSync(resolved) ? resolved
        : fs.existsSync(resolved + ".ts") ? resolved + ".ts"
        : resolved + ".tsx";
      return load(path.relative(root, next), imports);
    }
    throw new Error("unexpected import " + name + " from " + relative);
  });
  return exports;
}

const catalog = load("features/nightStudio/flagshipCatalog.ts");
const demo = load("features/nightStudio/demoTimer.ts");
const music = load("features/nightStudio/studios/music/palette.ts");

assert.equal(catalog.FLAGSHIP_STUDIOS.length, 9);
assert.deepEqual(catalog.FLAGSHIP_WAVES.map((wave) => wave.id), ["music", "visualArts", "codingScience"]);
assert.equal(catalog.resolveNightStudioDeepLink({ studio: "coding-lab" }).id, "coding-lab");
assert.equal(catalog.resolveNightStudioDeepLink({ topic: "coding-basics" }).id, "coding-lab");
assert.equal(catalog.resolveNightStudioDeepLink({ module: "piano" }).id, "piano");
assert.equal(catalog.resolveNightStudioDeepLink({ studio: "unknown" }), null);

const screen = read("app/night-studio.tsx");
const stage = read("features/nightStudio/FlagshipStudioStage.tsx");
const deck = read("features/nightStudio/FlagshipStudioDeck.tsx");
const discover = read("app/(tabs)/discover.tsx");
const layout = read("app/(tabs)/_layout.tsx");
const bar = read("app/components/ScrollableTabBar.tsx");

assert.match(screen, /FlagshipStudioDeck/);
assert.match(screen, /FlagshipStudioStage/);
assert.match(screen, /NightStudioB2BBanner/);
assert.match(screen, /demo\.startLesson\(studio\.wave, studio\.id\)/);
assert.match(screen, /demo\.pauseLesson/);
assert.match(screen, /setPaywall\(true\)/);
assert.match(screen, /DemoPaywallModal/);
assert.match(screen, /resolveNightStudioDeepLink/);
assert.match(screen, /subscriptionTier=\{demo\.subscriptionTier\}/);
assert.doesNotMatch(screen, /from ["'].*NightStudioMusicHub["']/);
assert.doesNotMatch(screen, /from ["'].*NightStudioVisualArtsHub["']/);
assert.doesNotMatch(screen, /from ["'].*NightStudioCodingScienceHub["']/);

assert.match(stage, /lazy\(\(\) => import\("\.\/studios\/music\/NightStudioMusicHub"\)\)/);
assert.match(stage, /lazy\(\(\) => import\("\.\/studios\/visualArts\/NightStudioVisualArtsHub"\)\)/);
assert.match(stage, /lazy\(\(\) => import\("\.\/studios\/codingScience\/NightStudioCodingScienceHub"\)\)/);
assert.match(stage, /Suspense/);
assert.match(deck, /Music & Performance|FLAGSHIP_WAVES/);
assert.match(deck, /#09090B|#141418|#D4AF37|#F8F7F4|#B8B3A6/);

assert.match(discover, /Coding Basics/);
assert.match(discover, /studio: "coding-lab"/);
assert.match(discover, /topic: "coding"/);
assert.match(discover, /module: "coding-lab"/);
assert.match(discover, /ts: String\(Date\.now\(\)\)/);
assert.match(screen, /if \(!demo\.ready\) return;/);
assert.match(screen, /handledDeepLinkKey/);
assert.match(screen, /router\.setParams/);
assert.match(screen, /nightStudioVisibleSurface/);

assert.match(layout, /name="night-studio"/);
assert.doesNotMatch(layout, /name="coding-lab"|name="piano-studio"|name="astronomy"/);
assert.doesNotMatch(bar, /coding-lab|astronomy|anatomy-biology/);

const started = demo.startDemoClock(demo.emptyDemoClock(), "music", "piano", 5_000);
assert.equal(started.started, true);
const paused = demo.pauseDemoClock(started, 20_000);
assert.equal(demo.elapsedSeconds(paused, 80_000), 15);
assert.equal(demo.isDemoExpired(paused, 900_000), false);
const resumed = demo.resumeDemoClock(paused, 80_000);
assert.equal(demo.elapsedSeconds(resumed, 95_000), 30);

assert.equal(music.contrastRatio("#F8F7F4", "#141418") >= 4.5, true);
assert.equal(music.contrastRatio("#B8B3A6", "#141418") >= 4.5, true);
assert.equal(music.contrastRatio("#F5D77F", "#141418") >= 4.5, true);
assert.equal(music.contrastRatio("#D4AF37", "#141418") >= 4.5, true);
assert.equal(music.contrastRatio("#F8F7F4", "#09090B") >= 4.5, true);

console.log("PASS: Night Studio hub wires nine lazy studios, demo pause, paywall, and Coding Basics deep link");
