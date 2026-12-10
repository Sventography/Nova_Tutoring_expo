"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");

const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
const config = fs.readFileSync(path.join(root, "app.config.js"), "utf8");
assert.equal(appJson.expo.version, "2.0.0");
assert.equal(appJson.expo.android.versionCode, 4);
assert.match(config, /version:\s*appJson\.expo\.version/);
assert.match(config, /versionCode:\s*appJson\.expo\.android\.versionCode/);

const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf8");
assert.match(gradle, /file\("\.\.\/\.\.\/app\.json"\)/);
assert.equal(gradle.includes('versionName "1.5.0"'), false);
assert.equal(gradle.includes("versionCode 3"), false);
const releaseType = gradle.split("buildTypes {")[1].split("packagingOptions")[0];
assert.match(releaseType, /signingConfig signingConfigs\.release/);
assert.equal(releaseType.includes("signingConfigs.debug"), true);
assert.equal(releaseType.split("release {")[1].includes("signingConfigs.debug"), false);

const ignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
assert.match(ignore, /^secrets\/$/m);
assert.match(ignore, /^\*\.jks$/m);
assert.match(ignore, /^\*\.keystore$/m);
assert.equal(ignore.includes("secrets/google-play-service-account.json"), false);

const account = fs.readFileSync(path.join(root, "app/(tabs)/account.tsx"), "utf8");
const pick = account.split("async function onPickAvatar")[1].split("async function onSignOut")[0];
assert.match(pick, /Platform\.OS === "ios"/);
assert.match(pick, /requestMediaLibraryPermissionsAsync/);
assert.match(pick, /launchImageLibraryAsync/);
const beforeLaunch = pick.split("launchImageLibraryAsync")[0];
assert.match(beforeLaunch, /Platform\.OS === "ios"/);
assert.equal(fs.existsSync(path.join(root, "app/_lib/pickImage.ts")), false);
assert.match(gradle, /eas-build\.gradle/);
assert.equal(gradle.includes("eas-build-inject-android-credentials.gradle"), false);

const manifest = fs.readFileSync(path.join(root, "android/app/src/main/AndroidManifest.xml"), "utf8");
assert.match(manifest, /android\.permission\.READ_EXTERNAL_STORAGE" tools:node="remove"/);
assert.match(manifest, /android\.permission\.WRITE_EXTERNAL_STORAGE" tools:node="remove"/);
assert.equal(/android:name="android\.permission\.SYSTEM_ALERT_WINDOW"/.test(manifest), false);

console.log("android play release checks passed");
