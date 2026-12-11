"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const root = path.resolve(__dirname, "..");
const eas = JSON.parse(fs.readFileSync(path.join(root, "eas.json"), "utf8"));
const profile = eas.build["android-closed-test"];
assert.ok(profile, "An isolated Android closed-test profile is required");
assert.equal(profile.extends, "production");
assert.equal(profile.environment, "preview");
assert.equal(profile.distribution, "store");
assert.equal(profile.developmentClient, false);
assert.equal(profile.android.buildType, "app-bundle");
assert.equal(profile.android.credentialsSource, "remote");
assert.equal(profile.android.autoIncrement, false);
assert.equal(profile.android.gradleCommand, undefined);
assert.equal(profile.android.withoutCredentials, undefined);
assert.equal(eas.cli.appVersionSource, "local");

const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
// Evaluate the real config with an isolated environment; never read .env or call a service.
function resolveConfig(env) {
  const source = fs.readFileSync(path.join(root, "app.config.js"), "utf8")
    .replace("export default", "module.exports =");
  const context = { module: { exports: {} }, require: createRequire(path.join(root, "app.config.js")),
    process: { env }, Buffer, URL };
  vm.runInNewContext(source, context);
  return JSON.parse(JSON.stringify(context.module.exports({ config: appJson.expo })));
}
const jwt = (role, ref) => `e30.${Buffer.from(JSON.stringify({ role, ref })).toString("base64url")}.fixture`;
const env = {
  ...eas.build.production.env, ...profile.env,
  EAS_BUILD_PROFILE: "android-closed-test", EAS_BUILD_PLATFORM: "android",
  EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt("anon", "gouhhltupxaycuysdtrw"),
};
const resolved = resolveConfig(env);
assert.equal(resolved.android.versionCode, 4);
assert.equal(resolved.version, "2.0.0");
assert.equal(resolved.android.package, "com.sventography.novatutoring");
assert.equal(resolved.extra.backendBase, "https://nova106-wallet-staging.onrender.com");
assert.equal(resolved.extra.EXPO_PUBLIC_SUPABASE_URL, "https://gouhhltupxaycuysdtrw.supabase.co");
// EAS can evaluate app config before EAS_BUILD_PLATFORM is populated.
assert.deepEqual(resolveConfig({ ...env, EAS_BUILD_PLATFORM: undefined }), resolved);
assert.doesNotThrow(() => resolveConfig({ ...env, EXPO_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_fixture" }));

for (const override of [
  { EXPO_PUBLIC_BACKEND_URL: "" },
  { EXPO_PUBLIC_BACKEND_URL: "https://nove-tutoring-backend.onrender.com" },
  { EXPO_PUBLIC_BACKEND_URL: "https://nova106-wallet-staging.onrender.com.evil.invalid" },
  { EXPO_PUBLIC_SUPABASE_URL: "" },
  { EXPO_PUBLIC_SUPABASE_URL: "https://other.supabase.co" },
  { EXPO_PUBLIC_SUPABASE_ANON_KEY: "" },
  { EXPO_PUBLIC_SUPABASE_ANON_KEY: "sb_secret_fixture" },
  { EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt("service_role", "gouhhltupxaycuysdtrw") },
  { EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt("anon", "other") },
  { EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt("anon", undefined) },
  { EXPO_PUBLIC_SUPABASE_ANON_KEY: "e30.invalid.fixture" },
  { EXPO_PUBLIC_SUPABASE_ANON_KEY: "not-a-public-key" },
  { EAS_BUILD_PLATFORM: "ios" },
]) assert.throws(() => resolveConfig({ ...env, ...override }), undefined, JSON.stringify(Object.keys(override)));

// The guard is scoped to this new profile. Existing iOS and production output stays unchanged.
const ordinary = resolveConfig({});
assert.deepEqual(resolveConfig({ EAS_BUILD_PROFILE: "production", EAS_BUILD_PLATFORM: "ios" }), ordinary);
assert.deepEqual(resolved.ios, ordinary.ios);
assert.equal(ordinary.ios.buildNumber, "109");
assert.equal(ordinary.extra.backendBase, "https://nove-tutoring-backend.onrender.com");
console.log("PASS Android closed-test profile, real Expo config, 13 rejected unsafe inputs, version and iOS preservation (fixtures only)");
