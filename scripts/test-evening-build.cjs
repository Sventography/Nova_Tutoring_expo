"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const cache = new Map();
const store = new Map();

function load(rel) {
  const filename = path.resolve(root, rel.endsWith(".ts") ? rel : rel + ".ts");
  if (cache.has(filename)) return cache.get(filename);
  const source = fs.readFileSync(filename, "utf8");
  const { outputText, diagnostics } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal((diagnostics || []).filter(item => item.category === ts.DiagnosticCategory.Error).length, 0, filename);
  const mod = { exports: {} };
  const localRequire = (dep) => {
    if (dep.includes("async-storage")) {
      return { default: {
        getItem: async (key) => store.get(key) ?? null,
        setItem: async (key, value) => { store.set(key, value); },
        removeItem: async (key) => { store.delete(key); },
      } };
    }
    if (dep.includes("withStorageLock")) return { withStorageLock: (_key, action) => action() };
    if (!dep.startsWith(".")) throw new Error("unexpected import " + dep);
    return load(path.relative(root, path.resolve(path.dirname(filename), dep)));
  };
  new Function("exports", "require", "module", "__filename", "__dirname", outputText)(
    mod.exports, localRequire, mod, filename, path.dirname(filename)
  );
  cache.set(filename, mod.exports);
  return mod.exports;
}

const stars = load("features/nightStudio/starMap.ts");
const duel = load("features/riddles/duel.ts");
const capsule = load("features/journal/timeCapsule.ts");
const campfire = load("features/dailyQuest/campfire.ts");
const boss = load("features/discover/bossGate.ts");
const checkpoint = load("features/discover/adventureCheckpoint.ts");
const adventures = load("app/_lib/adventureModel.ts");

const photo = stars.constellationsFor(["photo-1"]);
assert.equal(photo.length, 1);
assert.equal(photo[0].lit, 1);
assert.equal(photo[0].complete, false);
assert.equal(stars.viewableConstellation(photo, "photo"), null);
const finished = stars.constellationsFor(["photo-1", "photo-2", "photo-3", "music-1"]);
assert.equal(finished.find(row => row.interest === "photo").complete, true);
assert.equal(stars.viewableConstellation(finished, "photo").stars.length, 3);
assert.equal(stars.constellationsFor([]).length, 0, "an empty sky stays hidden");

const riddles = duel.pickDuelRiddles(7);
assert.equal(riddles.length, 3);
assert.deepEqual(duel.pickDuelRiddles(7).map(item => item.a), riddles.map(item => item.a));
assert.equal(duel.riddleMatches("a towel", "towel"), true);
assert.equal(duel.riddleMatches("piano", "towel"), false);
const you = duel.scoreRounds([{ correct: true, millis: 1000 }, { correct: true, millis: 1000 }, { correct: false, millis: 20000 }]);
const them = duel.scoreRounds([{ correct: true, millis: 9000 }, { correct: false, millis: 20000 }, { correct: false, millis: 20000 }]);
assert.equal(duel.judgeDuel(you, them, "friend"), "you");
assert.equal(duel.judgeDuel(you, you, "parent"), "draw");
const tiedFast = duel.scoreRounds([{ correct: true, millis: 500 }, { correct: false, millis: 0 }, { correct: false, millis: 0 }]);
const tiedSlow = duel.scoreRounds([{ correct: true, millis: 4000 }, { correct: false, millis: 0 }, { correct: false, millis: 0 }]);
assert.equal(duel.judgeDuel(tiedFast, tiedSlow, "parent"), "you");
const playedAt = "2026-12-09T18:00:00.000Z";
const clean = duel.sanitizeDuelResult({
  opponent: "parent", you, them, winner: "you", playedAt, durationSeconds: 40,
});
assert.equal(clean.winner, "you");
assert.equal(JSON.stringify(clean).includes("towel"), false);
assert.equal(duel.sanitizeDuelResult({ ...clean, answer: "towel", q: "secret" }), null);
assert.equal(duel.sanitizeDuelResult({ ...clean, winner: "friend" }), null);
assert.match(duel.duelSummary(clean), /You beat Parent, 2–1/);

const now = new Date("2026-12-16T12:00:00.000Z");
const notes = [
  { id: "older", createdAt: "2026-12-01T12:00:00.000Z" },
  { id: "recent", createdAt: "2026-12-14T12:00:00.000Z" },
  { id: "week", createdAt: "2026-12-09T12:00:00.000Z" },
];
assert.equal(capsule.dueCapsule(notes, [], now).id, "older");
assert.equal(capsule.dueCapsule(notes, ["older"], now).id, "week");
assert.equal(capsule.dueCapsule([{ id: "recent", createdAt: "2026-12-14T12:00:00.000Z" }], [], now), null);
assert.equal(capsule.capsuleEventKey("user", "older"), "time-capsule:user:older");
const quiz = {
  status: "quiz", note_id: "older",
  prompts: [
    { prompt: "Which title?", choices: ["A", "B", "C", "D"] },
    { prompt: "Which line?", choices: ["1", "2", "3", "4"] },
  ],
};
assert.equal(capsule.parseCapsule(quiz).status, "quiz");
assert.throws(() => capsule.parseCapsule({ ...quiz, prompts: [{ ...quiz.prompts[0], correct: 0 }, quiz.prompts[1]] }));
assert.equal(capsule.parseCapsule({ status: "applied", note_id: "older", balance: 20, coins_awarded: 12 }).coinsAwarded, 12);
assert.throws(() => capsule.parseCapsule({ status: "duplicate", note_id: "older", balance: 20, coins_awarded: 12 }));
assert.throws(() => capsule.parseCapsule({ status: "applied", note_id: "older", balance: 20, coins_awarded: 8 }));
assert.equal(capsule.parseCapsule({ status: "closed" }).status, "closed");

const today = "2026-12-09";
const held = campfire.resolveCampfire(["2026-12-08", "2026-12-09"], today, 1, null, 0);
assert.equal(held.streak, 2);
assert.equal(held.logsHeld, 1);
const bridged = campfire.resolveCampfire(["2026-12-07", "2026-12-09"], today, 1, null, 0);
assert.equal(bridged.streak, 2);
assert.equal(bridged.logsHeld, 0);
assert.equal(bridged.protectedDay, "2026-12-08");
const again = campfire.resolveCampfire(["2026-12-07", "2026-12-09"], today, againLogs(bridged), bridged.protectedDay, bridged.best);
assert.deepEqual(again, bridged, "reading the campfire again does not spend a second log");
assert.equal(campfire.resolveCampfire(["2026-12-07", "2026-12-09"], today, 0, null, 0).streak, 1);
const oneMiss = campfire.resolveCampfire(["2026-12-07"], today, 1, null, 4);
assert.equal(oneMiss.streak, 1);
assert.equal(oneMiss.logsHeld, 0);
assert.equal(oneMiss.protectedDay, "2026-12-08");
const twoMiss = campfire.resolveCampfire(["2026-12-06"], today, 1, null, 4);
assert.equal(twoMiss.streak, 0);
assert.equal(twoMiss.logsHeld, 1);
assert.equal(twoMiss.best, 4);
assert.equal(campfire.resolveCampfire(["2026-12-08"], today, 0, null, 0).streak, 1);
assert.equal(campfire.flameForStreak(1), 1);
assert.equal(campfire.flameForStreak(14), 5);
assert.equal(campfire.campfireLogKey("user", 2), "campfire-log:user:2");
const ready = { status: "ready", streak: 2, logs_held: 0, best: 2, flame: 2, balance: 40 };
assert.equal(campfire.parseCampfire(ready).flame, 2);
assert.equal(campfire.campfireVisible(campfire.parseCampfire(ready)), true);
assert.equal(campfire.campfireVisible(campfire.parseCampfire({ status: "ready", streak: 0, logs_held: 0, best: 0, flame: 0, balance: 10 })), false);
assert.throws(() => campfire.parseCampfire({ ...ready, flame: 5 }));
assert.equal(campfire.parseCampfire({ status: "closed" }).status, "closed");

function againLogs(state) { return state.logsHeld; }

const film = adventures.ADVENTURES.find(item => item.id === "silent-film");
assert.equal(boss.isChapterGate("silent-film", film.start, film.start), true);
assert.equal(boss.isChapterGate("silent-film", "sound-warm", film.start), false);
assert.equal(boss.chapterUnlocked(false), false);
assert.equal(boss.chapterUnlocked(true), true);
assert.equal(boss.bossEventKey("user", "silent-film"), "adventure-boss:user:silent-film");
const bossQuiz = {
  status: "quiz", adventure_id: "silent-film",
  prompts: quiz.prompts,
};
assert.equal(boss.parseBoss(bossQuiz).adventureId, "silent-film");
assert.equal(boss.parseBoss({
  status: "applied", adventure_id: "moon-outpost", cosmetic: "cosmetic:boss-lunar-pin", chapter: 2,
}).chapter, 2);
assert.throws(() => boss.parseBoss({
  status: "applied", adventure_id: "moon-outpost", cosmetic: "cosmetic:other", chapter: 2,
}));
assert.throws(() => boss.parseBoss({ ...bossQuiz, prompts: [{ ...quiz.prompts[0], correct_index: 1 }, quiz.prompts[1]] }));

const oldSave = JSON.stringify({ steps: [], selected: null });
assert.equal(checkpoint.decodeAdventure(film, oldSave).bossCleared, false);
assert.equal(checkpoint.decodeAdventure(film, null).bossCleared, false);

async function checkSave() {
  const key = checkpoint.adventureKey("owner", film.id);
  await checkpoint.saveAdventure(key, { sceneId: film.start, steps: [] }, null, true);
  await checkpoint.saveAdventure(key, { sceneId: film.start, steps: [] }, 0);
  assert.equal(JSON.parse(store.get(key)).bossCleared, true, "a later scene save keeps the cleared chapter");
  assert.equal(checkpoint.decodeAdventure(film, store.get(key)).bossCleared, true);
  await checkpoint.saveAdventure(key, { sceneId: film.start, steps: [] }, null, false);
  assert.equal(JSON.parse(store.get(key)).bossCleared, false);
}

const screen = fs.readFileSync(path.join(root, "app/(tabs)/_layout.tsx"), "utf8");
assert.equal(screen.includes('name="star-map"'), false);
assert.equal(screen.includes('name="duel"'), false);
assert.match(fs.readFileSync(path.join(root, "app/night-studio.tsx"), "utf8"), /NightStarMap/);
assert.match(fs.readFileSync(path.join(root, "app/(tabs)/journal.tsx"), "utf8"), /TimeCapsuleCard/);
assert.match(fs.readFileSync(path.join(root, "app/daily-quests.tsx"), "utf8"), /QuestCampfire/);
assert.match(fs.readFileSync(path.join(root, "app/(tabs)/brainteasers.tsx"), "utf8"), /RiddleDuel/);
assert.match(fs.readFileSync(path.join(root, "app/components/LearningAdventure.tsx"), "utf8"), /isChapterGate/);

checkSave().then(() => console.log("evening build logic passed")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
