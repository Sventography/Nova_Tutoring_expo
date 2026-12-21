"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");

function load(filename) {
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(output.diagnostics.length, 0, filename);
  const exports = {};
  new Function("exports", "require", output.outputText)(exports, (name) => {
    if (name.endsWith(".ts")) return load(path.resolve(path.dirname(filename), name));
    throw new Error("unexpected import " + name);
  });
  return exports;
}

const catalog = load(path.join(root, "app/_lib/nightCatalog.ts"));
assert.equal(catalog.INTERESTS.length, 37);
for (const interest of catalog.INTERESTS) {
  const lessons = catalog.challengesFor(interest.id);
  assert.equal(lessons.length, 3, interest.id);
  assert.equal(new Set(lessons.map((lesson) => lesson.id)).size, 3, interest.id);
}
const done = ["photo-1"];
const next = catalog.freshNight(["photo", "music", "weld"], done);
assert.equal(next.photo, "photo-2");
assert.equal(next.music, "music-1");
const kept = catalog.serveNight(["photo"], done, { photo: "photo-1" });
assert.equal(kept.photo, "photo-1");

const screen = fs.readFileSync(path.join(root, "app/night-studio.tsx"), "utf8");
assert.match(screen, /saveJournalCopy/);
assert.match(screen, /buildJournalCopy\("night-studio"/);
assert.doesNotMatch(screen, /Tabs/);
assert.match(screen, /<StudyStage/);
const discover = fs.readFileSync(path.join(root, "app/(tabs)/discover.tsx"), "utf8");
assert.match(discover, /\["Night Studio", "\/night-studio"\]/);
const config = fs.readFileSync(path.join(root, "app.config.js"), "utf8");
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
assert.match(config, /version:\s*appJson\.expo\.version/);
assert.equal(appJson.expo.version, "2.0.0");
assert.equal(appJson.expo.android.versionCode, 4);
assert.match(config, /buildNumber:\s*"114"/);
assert.equal(appJson.expo.ios.buildNumber, "114");
const plist = fs.readFileSync(path.join(root, "ios/NovaTutoring/Info.plist"), "utf8");
const project = fs.readFileSync(path.join(root, "ios/NovaTutoring.xcodeproj/project.pbxproj"), "utf8");
assert.match(plist, /<key>CFBundleShortVersionString<\/key>\s*<string>2\.0\.0<\/string>/);
assert.equal(project.split("MARKETING_VERSION = 2.0.0;").length - 1, 2);
assert.match(plist, /<key>CFBundleVersion<\/key>\s*<string>114<\/string>/);
assert.equal(project.split("CURRENT_PROJECT_VERSION = 114;").length - 1, 2);
assert.equal(project.includes("CURRENT_PROJECT_VERSION = 107;"), false);
assert.equal(project.includes("CURRENT_PROJECT_VERSION = 106;"), false);
assert.match(screen, /Could not read tonight\. Retry/);

const disk = new Map();
function loadProgress(filename) {
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", output.outputText)(exports, (name) => {
    if (name === "@react-native-async-storage/async-storage") {
      return { default: {
        getItem: async (key) => disk.has(key) ? disk.get(key) : null,
        setItem: async (key, value) => { disk.set(key, value); },
      } };
    }
    if (name.includes("withStorageLock")) return { withStorageLock: (_key, action) => action() };
    if (name.includes("nightCatalog")) return catalog;
    const resolved = path.resolve(path.dirname(filename), name.endsWith(".ts") ? name : name + ".ts");
    return load(resolved);
  });
  return exports;
}
(async () => {
  const studio = loadProgress(path.join(root, "features/nightStudio/progress.ts"));
  const key = studio.studioKey("reader");
  disk.set(key, JSON.stringify({ tonight: ["photo", "music", "weld"], done: ["photo-1"], paid: [], served: { photo: "photo-1" } }));
  const read = await studio.readStudio(key);
  assert.deepEqual(read.tonight, ["photo", "music", "weld"]);
  assert.deepEqual(read.done, ["photo-1"]);
  assert.equal(read.served.photo, "photo-1");
  for (const broken of ["{", "null", "[]", JSON.stringify({ tonight: "photo", done: [], paid: [], served: {} }), JSON.stringify({ tonight: [1], done: [], paid: [], served: {} }), JSON.stringify({ served: { photo: 1 } })]) {
    disk.set(key, broken);
    await assert.rejects(studio.readStudio(key), /Could not read tonight/);
    await assert.rejects(studio.updateStudio(key, (current) => current), /Could not read tonight/);
    assert.equal(disk.get(key), broken, "a bad night is left untouched");
  }
  console.log("night studio checks passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
