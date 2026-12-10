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
const discover = fs.readFileSync(path.join(root, "app/(tabs)/discover.tsx"), "utf8");
assert.match(discover, /\["Night Studio", "\/night-studio"\]/);
const config = fs.readFileSync(path.join(root, "app.config.js"), "utf8");
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
assert.match(config, /version:\s*appJson\.expo\.version/);
assert.equal(appJson.expo.version, "2.0.0");
assert.equal(appJson.expo.android.versionCode, 4);
assert.match(config, /buildNumber:\s*"107"/);
assert.equal(appJson.expo.ios.buildNumber, "107");
const plist = fs.readFileSync(path.join(root, "ios/NovaTutoring/Info.plist"), "utf8");
const project = fs.readFileSync(path.join(root, "ios/NovaTutoring.xcodeproj/project.pbxproj"), "utf8");
assert.match(plist, /<key>CFBundleShortVersionString<\/key>\s*<string>2\.0\.0<\/string>/);
assert.equal(project.split("MARKETING_VERSION = 2.0.0;").length - 1, 2);
assert.match(plist, /<key>CFBundleVersion<\/key>\s*<string>107<\/string>/);
assert.equal(project.split("CURRENT_PROJECT_VERSION = 107;").length - 1, 2);
assert.equal(project.includes("CURRENT_PROJECT_VERSION = 106;"), false);
const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf8");
assert.match(gradle, /file\("\.\.\/\.\.\/app\.json"\)/);
assert.equal(gradle.includes('versionName "1.5.0"'), false);
assert.equal(gradle.includes("versionCode 3"), false);
const releaseType = gradle.split("buildTypes {")[1].split("packagingOptions")[0];
assert.match(releaseType, /signingConfig signingConfigs\.release/);
assert.equal(releaseType.includes("signingConfigs.debug"), true);
assert.equal(releaseType.split("release {")[1].includes("signingConfigs.debug"), false);
console.log("night studio checks passed");
