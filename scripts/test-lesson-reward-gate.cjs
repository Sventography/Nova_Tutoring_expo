"use strict";
// Lesson coins stay off on the client until the matching server flag is approved.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");

function load(file, imports, env) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const api = {};
  vm.runInNewContext(code, {
    exports: api,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), "Unexpected import " + name);
      return imports[name];
    },
    process: { env },
    Error, JSON, Promise,
  });
  return api;
}

const reward = load("features/discover/lessonReward.ts", {
  "../../app/_lib/discoveryModel": { discoveryForId: id => id === "science-shadow" ? { id } : null },
  "../../app/_lib/guestWallet": {},
  "../storage/withStorageLock": { withStorageLock: async (_key, fn) => fn() },
}, {});

assert.equal(reward.lessonRewardsEnabled(), false);
assert.equal(load("features/discover/lessonReward.ts", {
  "../../app/_lib/discoveryModel": { discoveryForId: () => null },
  "../../app/_lib/guestWallet": {},
  "../storage/withStorageLock": { withStorageLock: async (_key, fn) => fn() },
}, { EXPO_PUBLIC_LESSON_REWARDS_ENABLED: "true" }).lessonRewardsEnabled(), true);

async function runHook(flag) {
  const calls = [];
  const hook = load("features/discover/useLessonReward.ts", {
    react: {
      useRef: current => ({ current }),
      useState: initial => [initial, () => {}],
    },
    "@react-native-async-storage/async-storage": { default: {} },
    "../../app/context/CoinsContext": { useCoins: () => ({ refreshCoins: async () => { calls.push("refresh"); } }) },
    "../../app/context/UserContext": { useUser: () => ({ session: { user: { id: "u1" } }, ready: true, supabaseUserId: "u1" }) },
    "../commerce/verifiedWalletRequest": { verifiedWalletRequest: async () => { calls.push("wallet"); return {}; } },
    "../learning/coinCelebration": { celebrateLesson: () => { calls.push("celebrate"); } },
    "./lessonReward": {
      lessonRewardsEnabled: () => flag,
      lessonReceipt: () => { throw Error("should not parse"); },
      creditGuestLesson: async () => { calls.push("guest"); return {}; },
    },
  }, {});
  const api = hook.useLessonReward();
  await api.claimLesson("science-shadow");
  return { api, calls };
}

(async () => {
  const off = await runHook(false);
  assert.equal(off.api.rewardsEnabled, false);
  assert.deepEqual(off.calls, []);
  const guestOff = load("features/discover/useLessonReward.ts", {
    react: { useRef: current => ({ current }), useState: initial => [initial, () => {}] },
    "@react-native-async-storage/async-storage": { default: {} },
    "../../app/context/CoinsContext": { useCoins: () => ({ refreshCoins: async () => {} }) },
    "../../app/context/UserContext": { useUser: () => ({ session: null, ready: true, supabaseUserId: null }) },
    "../commerce/verifiedWalletRequest": { verifiedWalletRequest: async () => { throw Error("wallet"); } },
    "../learning/coinCelebration": { celebrateLesson() {} },
    "./lessonReward": {
      lessonRewardsEnabled: () => false,
      lessonReceipt() {},
      creditGuestLesson: async () => { throw Error("guest credit"); },
    },
  }, {});
  await guestOff.useLessonReward().claimLesson("science-shadow");
  console.log("PASS lesson rewards stay gated off for signed-in and guest wallets");
})().catch(error => { console.error(error); process.exitCode = 1; });
