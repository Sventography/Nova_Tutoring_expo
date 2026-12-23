"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
const ts = require("typescript");

// Pure local fixtures. No network or database access.
function load(file, imports = {}) {
  const output = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const api = {};
  new Function("exports", "require", output.outputText)(api, key => {
    if (!Object.hasOwn(imports, key)) throw Error("Unexpected dependency: " + key);
    return imports[key];
  });
  return api;
}

const date = "2026-12-16";
const prompt = "What can you break, even if you never pick it up or touch it?";
const pair = [{ q: prompt }, { q: "What gets wet while drying?" }];
const wallet = load("app/_lib/guestWallet.ts");
const locks = load("features/storage/withStorageLock.ts");
const riddles = load("features/learning/riddles.ts", {
  "../../app/_lib/guestWallet": wallet, "../storage/withStorageLock": locks,
});
const coins = load("features/learning/coinCelebration.ts");
const react = {
  useCallback: fn => fn, useMemo: fn => fn(), useRef: current => ({ current }), useLayoutEffect: fn => fn(),
};

async function main() {
  for (const input of ["promise", "A heart!", "A VOW", "the law", "your heart", "a promise"]) {
    assert.equal(riddles.canonicalRiddleAnswer(prompt, input), "promise");
  }
  assert.equal(riddles.canonicalRiddleAnswer("What has a beat?", "a heart"), "a heart");
  assert.equal(riddles.canonicalRiddleAnswer(prompt, "law school"), "law school");
  assert.equal(riddles.riddleCountKey(null, date), "riddles:2026-12-16:count");
  assert.notEqual(riddles.riddleCountKey("A", date), riddles.riddleCountKey("B", date));

  const ownedCompanions = ["companion:astral_nova", "companion:aetherwyrm"];
  const legend = load("app/hooks/useLegendaryCompanions.ts", {
    react, "../_lib/canonId": load("app/_lib/canonId.ts"),
    "../context/CompanionContext": { useCompanion: () => ({ ownedCompanions, activeCompanionId: null }) },
  }).useLegendaryCompanions();
  const regular = legend.calculateCoinReward(2, "brainteaser").totalCoins;
  const bonus = legend.calculateCoinReward(10, "brainteaser_perfect").totalCoins;
  assert.deepEqual([regular, bonus], [4, 28], "Both passive bonuses stack in order");

  const state = new Map();
  let fail = false;
  const storage = {
    getItem: async key => state.get(key) ?? null,
    setItem: async (key, value) => {
      if (fail && key === wallet.GUEST_META_KEY) throw Error("Interrupted");
      state.set(key, value);
    },
  };
  const submit = (slot, correct = true, active = true) => riddles.submitGuestRiddle(
    storage, date, pair, slot, correct, regular, bonus, () => active,
  );
  await wallet.writeGuestWallet(storage, { value: 70, discovery: null, lessons: ["one"], quiz: "old" });
  assert.deepEqual((await riddles.guestRiddles(storage, date, pair)).results, []);
  await assert.rejects(() => submit(0, true, false));
  state.set("@nova/guest.reset.guard.v2", String(Date.now() + 10000));
  await assert.rejects(() => submit(0));
  state.delete("@nova/guest.reset.guard.v2");
  fail = true;
  await assert.rejects(() => submit(0));
  fail = false;
  assert.equal((await wallet.readGuestWallet(storage)).value, 70);
  const answers = await Promise.all([submit(0), submit(0)]);
  assert.equal(answers.filter(x => x.newlySubmitted).length, 1);
  assert.deepEqual((await riddles.guestRiddles(storage, date, pair)).results, [true]);
  const afterFirst = await wallet.readGuestWallet(storage);
  await wallet.writeGuestWallet(storage, wallet.withGuestCredit(afterFirst, 75, "achievement", "abc"));
  const final = await submit(1);
  assert.deepEqual([final.answerCoins, final.perfectBonusCoins, final.balance], [4, 28, 107]);
  assert.equal((await submit(1)).newlySubmitted, false);
  const actual = await wallet.readGuestWallet(storage);
  assert.deepEqual([actual.value, actual.achievements, actual.lessons, actual.quiz], [107, ["abc"], ["one"], "old"]);
  assert.deepEqual((await riddles.guestRiddles(storage, "2026-12-17", pair)).results, []);
  for (const [a, b] of [[false, true], [true, false], [false, false]]) {
    state.clear();
    await submit(0, a);
    assert.equal((await submit(1, b)).perfectBonusCoins, 0);
    assert.equal((await wallet.readGuestWallet(storage)).value, regular * (Number(a) + Number(b)));
  }
  state.clear();
  state.set("riddles:" + date + ":count", "1");
  state.set("riddles:" + date + ":correct", JSON.stringify({ [prompt]: true }));
  assert.equal((await submit(0)).newlySubmitted, false);
  assert.equal((await submit(1)).balance, 32, "Resumes second slot after upgrade");

  let submitted, header, after = 104, before = 100;
  let status = {
    day_key: date, question_0: prompt, question_1: pair[1].q,
    slot0_answered: true, slot0_correct: true, answered_count: 1,
    submitted_slot: 0, newly_submitted: true, is_correct: true,
    answer_coins: 4, perfect_bonus_coins: 0, total_coins_awarded: 4,
  };
  const hooks = load("app/hooks/useServerBrainteaserEconomy.ts", {
    react, "../../features/learning/riddles": riddles,
    "../../features/learning/readRewardBalance": { readRewardBalance: async () => before },
    "../context/UserContext": { useUser: () => ({ supabaseUserId: "A", session: { user: { id: "A" }, access_token: "fixture" } }) },
    "../context/CoinsContext": { useCoins: () => ({ refreshCoins: async opts => opts.onVerifiedBalance(after) }) },
    "../lib/supabase": { supabase: { rpc: (fn, params) => {
      submitted = params;
      return { setHeader: (name, value) => { header = [name, value]; return Promise.resolve({ data: [status], error: null }); } };
    } } },
  }).useServerBrainteaserEconomy();
  const events = [];
  const unsubscribe = coins.subscribeCoinRewards("A", item => events.push(item));
  const first = () => hooks.submitAnswer({ slot: 0, question: prompt, answer: "a vow" });
  const one = await first();
  assert.deepEqual(submitted, { p_slot: 0, p_question: prompt, p_answer: "promise" });
  assert.deepEqual(header, ["Authorization", "Bearer fixture"]);
  after = 103;
  assert.equal((await first()).balance, null, "Partial wallet credit is never presented as the full amount");
  before = null;
  assert.equal((await first()).balance, null);
  for (const invalid of [{ balance: null }, { newlySubmitted: false }, { isCorrect: false },
    { totalCoinsAwarded: 5 }, { balance: 2 }, { slot0Correct: false }]) {
    coins.celebrateRiddle("A", { ...one, ...invalid });
  }
  coins.celebrateRiddle("B", one);
  assert.deepEqual(events, []);
  coins.celebrateRiddle("A", one);
  coins.celebrateRiddle("A", one);
  before = 104;
  after = 136;
  status = { ...status, slot1_answered: true, slot1_correct: true, submitted_slot: 1, answered_count: 2,
    perfect_bonus_coins: 28, total_coins_awarded: 32 };
  const two = await hooks.submitAnswer({ slot: 1, question: pair[1].q, answer: "towel" });
  coins.celebrateRiddle("A", { ...two, slot0Correct: false });
  assert.equal(events.length, 1, "No perfect event when a slot was missed");
  coins.celebrateRiddle("A", two);
  coins.celebrateRiddle("A", two);
  assert.deepEqual(events.map(x => [x.amount, x.balance, !!x.shower]), [[4,104,false], [4,108,false], [28,136,true]]);
  assert.equal(events.reduce((sum, item) => sum + item.amount, 0), after - 100);
  coins.celebrateLesson("A", "light", 5, 141);
  coins.celebrateLesson("A", "light", 5, 141);
  coins.celebrateMilestone("A", "streak", date, 7, 148);
  coins.celebrateMilestone("A", "achievement", "one", 10, 158);
  assert.deepEqual(events.slice(3).map(x => x.amount), [5, 7, 10]);
  unsubscribe();
  const ui = fs.readFileSync("app/(tabs)/brainteasers.tsx", "utf8");
  assert.doesNotMatch(ui, /left today|come back tomorrow|awardCoins\(25|toast\.success/i);
  assert.equal(ui.split("You’ve completed today’s riddles.").length, 2);
  console.log("PASS daily riddles: four answers, stacked bonuses, signed receipts, duplicate taps, owner isolation, guest recovery, exact visual transfers.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
