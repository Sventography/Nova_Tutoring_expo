"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
const ts = require("typescript");

const source = fs.readFileSync("features/learning/coinCelebration.ts", "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const api = {};
new Function("exports", output.outputText)(api);
const { subscribeCoinRewards, createQuizSummary, celebrateQuest, celebrateGuestQuest, displayedBalance } = api;

(async () => {
  const shown = [];
  const quest = { status: "applied", dateKey: "2026-12-15", coins_awarded: 12, debt_paid: 8, balance: 32 };
  celebrateQuest("A", "complete_quiz", quest);
  const off = subscribeCoinRewards("A", item => shown.push(item));
  assert.equal(shown.length, 0, "No saved events at startup");
  for (const status of ["status", "incomplete", "duplicate"]) {
    celebrateQuest("A", "complete_quiz", { ...quest, status });
  }
  for (const coins_awarded of [0, -1, NaN, 1.5, 45]) {
    celebrateQuest("A", "complete_quiz", { ...quest, coins_awarded });
  }
  celebrateQuest("B", "complete_quiz", quest);
  celebrateGuestQuest("daily_quest", { dateKey: quest.dateKey, totalCoins: 12, questId: "complete_quiz" }, 20, 32);
  assert.equal(shown.length, 0, "Rejects non-credits and other wallets");
  celebrateQuest("A", "complete_quiz", quest);
  celebrateQuest("A", "complete_quiz", quest);
  celebrateQuest("A", "bonus", { ...quest, coins_awarded: 40, balance: 72 });
  assert.deepEqual(shown.map(item => item.amount), [12, 40], "One celebration per claim for net credit only");

  const quiz = createQuizSummary("round-1");
  const answer = { status: "answered", correct: true, coins_awarded: 3, debt_paid: 2,
    next: { status: "question", attempt_id: "round-1" } };
  quiz.answer(0, answer);
  quiz.answer(0, answer);
  quiz.answer(1, { ...answer, status: "duplicate" });
  quiz.answer(2, { ...answer, coins_awarded: 0 });
  quiz.answer(3, { ...answer, next: { ...answer.next, attempt_id: "other" } });
  quiz.answer(4, { ...answer, correct: false });
  quiz.answer(19, { ...answer, perfect_bonus: 27, perfect_debt_paid: 23, next: { ...answer.next, status: "complete" } });
  assert.equal(shown.length, 2, "No disruption during timed questions");
  await quiz.finish("A", () => true);
  await quiz.finish("A", () => true);
  await createQuizSummary("resumed").finish("A", () => true);
  assert.deepEqual(shown.map(item => item.amount), [12, 40, 33]);
  api.celebrateExtra("A", "studio", "one", 3, 75);
  api.celebrateExtra("A", "studio", "one", 3, 75);
  api.celebrateExtra("B", "archive", "one", 3, 75);
  api.celebrateExtra("A", "archive", "one", 0, 75);
  api.celebrateExtra("A", "archive", "one", 80, 75);
  api.celebrateExtra("A", "archive", "one", 75, 75);
  assert.deepEqual(shown.slice(3).map(item => item.amount), [3, 75]);
  off();

  const guests = [];
  const stop = subscribeCoinRewards(null, item => guests.push(item.amount));
  const meta = { dateKey: quest.dateKey, questId: "quiz_score_80", totalCoins: 20 };
  for (const invalid of ["purchase", "restore", "login", "add_coins", "set_coins"]) {
    celebrateGuestQuest(invalid, meta, 10, 30);
  }
  celebrateGuestQuest("daily_quest", meta, 10, 29);
  celebrateGuestQuest("daily_quest", { ...meta, questId: "other" }, 10, 30);
  celebrateGuestQuest("daily_quest", undefined, 10, 30);
  assert.deepEqual(guests, []);
  celebrateGuestQuest("daily_quest", meta, 10, 30);
  celebrateGuestQuest("daily_quest_bonus", { dateKey: quest.dateKey, totalCoins: 45 }, 30, 75);
  const guest = createQuizSummary("guest-round");
  guest.guest(0, Promise.resolve({ awarded: true, coinsAwarded: 5 }));
  guest.guest(1, Promise.resolve({ awarded: false, coinsAwarded: 5 }));
  guest.guest(2, Promise.reject(Error("Wallet write failed")));
  let release;
  guest.guest("perfect", new Promise(resolve => { release = resolve; }));
  const finishing = guest.finish(null, () => true);
  await Promise.resolve();
  assert.deepEqual(guests, [20, 45], "Waits for late perfect bonus without blocking the quiz");
  release({ awarded: true, coinsAwarded: 50 });
  await finishing;
  assert.deepEqual(guests, [20, 45, 55]);
  const cancelled = createQuizSummary("left-screen");
  cancelled.guest(0, Promise.resolve({ awarded: true, coinsAwarded: 10 }));
  await cancelled.finish(null, () => false);
  assert.deepEqual(guests, [20, 45, 55]);
  api.celebrateExtra(null, "event", "season-one", 10, 120);
  api.celebrateExtra(null, "event", "season-one", 10, 120);
  api.celebrateExtra(null, "certificate", "art", 500, 620);
  stop();
  celebrateGuestQuest("daily_quest", { ...meta, dateKey: "2026-12-16" }, 10, 30);
  assert.deepEqual(guests, [20, 45, 55, 10, 500], "No delivery to unmounted host");

  assert.deepEqual([-1, 0, .5, 1, 2].map(p => displayedBalance(115, 30, p)), [85, 85, 100, 115, 115]);
  console.log("PASS coin celebrations: net receipts, owner isolation, deduplication, quiz timing and final balance");
})().catch(error => { console.error(error); process.exitCode = 1; });
