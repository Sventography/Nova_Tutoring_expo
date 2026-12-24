"use strict";
// Confirm .easignore keeps gitignore secrets out of EAS uploads and still
// ships every file an iOS production build needs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const gitignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
const easignore = fs.readFileSync(path.join(root, ".easignore"), "utf8");

function rules(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

const gitRules = rules(gitignore);
const easRules = new Set(rules(easignore));
for (const rule of gitRules) {
  assert.ok(easRules.has(rule), `.easignore must keep gitignore rule: ${rule}`);
}

const required = [
  "app.config.js",
  "app.json",
  "eas.json",
  "package.json",
  "package-lock.json",
  "metro.config.js",
  "babel.config.js",
  "tsconfig.json",
  "plugins/withPrivateDatabaseBackup.js",
  "scripts/ensure-lfs-assets.cjs",
  "shared/username_filter_words.json",
  "compat/cross-spawn/index.cjs",
  "compat/query-string-decoder/index.cjs",
  "compat/metro-watcher-events.cjs",
  "assets/archive/lantern-017.png",
  "app/_lib/archiveArtifacts.ts",
  "app/components/PaperFold.tsx",
  "app/night-studio.tsx",
  "features/nightStudio/progress.ts",
  "ios/NovaTutoring/Info.plist",
  "android/app/build.gradle",
  "ios",
  "android",
  "app",
  "assets",
  "features",
  "components",
];
for (const relative of required) {
  assert.ok(fs.existsSync(path.join(root, relative)), `missing build input ${relative}`);
}

const ignoredPrefixes = [
  "server/",
  "supabase/",
  "docs/",
  "checkpoints/",
  "nova-backend/",
  "backend/",
  "tools/",
  "recovery/",
  "assets/backups/",
];
for (const prefix of ignoredPrefixes) {
  assert.ok(
    [...easRules].some((rule) => rule === `/${prefix}` || rule === prefix || rule === `/${prefix.slice(0, -1)}/` || rule === prefix.slice(0, -1) + "/"),
    `.easignore should exclude ${prefix}`
  );
}

assert.ok(easRules.has("scripts/test-*"), "local test scripts stay out of the EAS upload");
assert.equal(
  [...easRules].some((rule) => rule === "scripts/" || rule === "/scripts/" || rule === "scripts"),
  false,
  "scripts/ensure-lfs-assets.cjs must still upload"
);
assert.equal(
  [...easRules].some((rule) => ["app/", "/app/", "assets/", "/assets/", "ios/", "/ios/", "shared/", "/shared/"].includes(rule)),
  false,
  "client sources and native projects must upload"
);

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
assert.equal(pkg.scripts["eas-build-pre-install"], "node scripts/ensure-lfs-assets.cjs");

const metro = fs.readFileSync(path.join(root, "metro.config.js"), "utf8");
assert.equal(metro.includes("server/"), false);
assert.equal(metro.includes("supabase/"), false);

const appConfig = fs.readFileSync(path.join(root, "app.config.js"), "utf8");
assert.match(appConfig, /\.\/plugins\/withPrivateDatabaseBackup/);
assert.equal(appConfig.includes("server/"), false);
assert.equal(appConfig.includes("supabase/"), false);

console.log("PASS: .easignore keeps gitignore rules, drops non-client trees, and retains iOS build inputs");
