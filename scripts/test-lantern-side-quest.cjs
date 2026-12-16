"use strict";
// Offline story exercise. No backend, live QR code, account or coin service.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "../app");
const memory = new Map();
const storage = {
  multiGet: async keys => keys.map(key => [key, memory.get(key) ?? null]),
  getItem: async key => memory.get(key) ?? null,
  setItem: async (key, value) => { memory.set(key, value); },
  multiRemove: async keys => keys.forEach(key => memory.delete(key)),
};
const cache = new Map();
function load(name) {
  const file = path.resolve(root, name + ".ts");
  if (cache.has(file)) return cache.get(file);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  cache.set(file, exports);
  new Function("exports", "require", code)(exports, id => {
    if (id === "@react-native-async-storage/async-storage") return { default: storage };
    assert.ok(id.startsWith("."), "unexpected dependency " + id);
    return load(path.resolve(path.dirname(file), id));
  });
  return exports;
}
const state = load("utils/argState");
const { readQuest, followLead } = load("_lib/archiveQuest");
const { resolveArchiveReply, openLanternFieldNotes } = load("_lib/archiveConversation");
const { recoveredNotes } = load("_lib/journalModel");
const { CURSOR_CLUE_LINES } = load("_lib/archiveArtifacts");
const journal = async owner => recoveredNotes(await state.getArgDiscoveryState(owner), await state.getArchiveFlags(owner));
const say = (owner, input) => resolveArchiveReply(input, false, false, owner);

async function pick(owner, label) {
  const before = await readQuest(owner);
  assert.ok(before.beat.question.length > 10 && before.beat.hint.length > 10, before.beat.title);
  const selected = before.beat.actions.find(action => action.label.startsWith(label));
  assert.ok(selected && selected.prompt, "Missing option " + label + " at " + before.beat.title);
  assert.equal(await followLead(owner, selected.prompt), true, label);
  const after = await readQuest(owner);
  assert.notEqual(after.beat.title, before.beat.title, "no dead ends at " + label);
  assert.equal(await followLead(owner, selected.prompt), false, "a second tap must not skip a page");
}

async function play() {
  assert.equal(await readQuest(null), null);
  assert.equal(await say(null, "What was she counting?"), null);
  assert.deepEqual(await journal(null), []);
  await state.markEntryNoteDiscovered();
  const first = await readQuest(null);
  assert.equal(first.state.questMode, "offered");
  assert.deepEqual((await journal(null)).map(n => n.id), ["garden"]);
  assert.equal(await followLead(null, "What was she counting?"), false);
  await state.setQuestMode(null, "paused");
  cache.clear();
  assert.equal((await load("_lib/archiveQuest").readQuest(null)).state.questMode, "paused");
  for (const input of ["What was she counting?", "Read the Garden note", "Nora’s Last Lantern", "Who was N.V.?", "What is a star?"]) {
    assert.equal(await say(null, input), null, input);
  }
  assert.equal((await readQuest(null)).state.telescopeClueUnlocked, false);
  assert.equal(await readQuest("another"), null);
  await state.setQuestMode(null, "following");
  assert.equal(await followLead(null, "Read Nora’s notebook"), false);
  assert.equal(await say(null, "Find the UNERASED FIRST DRAFT"), null);
  for (const label of ["Hold the charts", "On the copy", "Trace the signature", "Ask Nova about"]) await pick(null, label);
  const beforeRabbit = await journal(null);
  assert.equal(beforeRabbit.at(-1).id, "prediction");
  assert.match(beforeRabbit.at(-1).body, /knot under the fold/);
  assert.ok(!beforeRabbit.some(note => note.id === "rabbit"));
  await state.setQuestMode(null, "paused");
  assert.equal(await say(null, "Read the rabbit label"), null);
  assert.equal((await openLanternFieldNotes(null)).artifact, undefined);
  assert.deepEqual(await journal(null), beforeRabbit);
  await state.setQuestMode(null, "following");
  for (const label of ["Turn over", "N.V. signed", "Read the practice", "How she changed", "Open the Library", "Ask Nova why", "Lantern"]) {
    await pick(null, label);
  }
  assert.equal((await readQuest(null)).beat.actions[0].fieldNotes, true);
  assert.equal((await say(null, "Find the UNERASED FIRST DRAFT")).artifact, true);
  assert.equal((await readQuest(null)).flags.draftRestored, false);
  await state.markArchiveFlag("copyRead");
  assert.equal(await say(null, "Were those really Nora's memories?").then(r => r?.finished), undefined);
  assert.equal((await say(null, "Find the UNERASED FIRST DRAFT")).framed, true);
  assert.equal((await readQuest(null)).completed, false);
  await pick(null, "Nova remembers what");
  const ending = await readQuest(null);
  assert.equal(ending.completed, true);
  assert.equal(ending.found.length, 11);
  assert.match(ending.beat.paper, /Thank you for keeping it, Nova/);
  const notes = await journal(null);
  assert.equal(notes.length, 15);
  assert.equal(new Set(notes.map(note => note.id)).size, notes.length);
  assert.doesNotMatch(notes.map(n => n.body).join(" "), /fieldOrder|contactSheet\.|https?:|Discord|Instagram/);
  await say(null, "Replay Session 017");
  assert.deepEqual(await journal(null), notes);
  await state.setQuestMode("another", "paused");
  assert.ok(await state.importGuestDiscoveries("another"));
  assert.equal((await readQuest("another")).state.questMode, "paused", "import cannot opt in");
  assert.deepEqual(await journal("another"), notes);
  await state.clearArgOwner("another");
  assert.equal((await state.getArgDiscoveryState("another")).questMode, "offered");
  assert.equal(await readQuest("another"), null);
  assert.deepEqual(await journal(null), notes);
  // Unlock bits from an interrupted or out-of-order save must never expose the ending.
  await state.markEntryNoteDiscovered("partial");
  await state.setQuestMode("partial", "following");
  for (const key of ["copyUnlocked", "copyRead", "draftRestored", "completed"]) await state.markArchiveFlag(key, "partial");
  assert.equal(await say("partial", "Replay Session 017"), null);
  assert.equal((await readQuest("partial")).found.length, 1);
  assert.deepEqual((await journal("partial")).map(note => note.id), ["garden"]);
  const initials = Object.values(CURSOR_CLUE_LINES).join(" ").split(" ").map(w => w[0]).join("").toLowerCase();
  assert.equal(initials, "shewasherefirst");
  for (const key of ["glowDescriptionRead", "lanternTraceRead"]) {
    await state.markArchiveFlag(key, key);
    await state.setQuestMode(key, "following");
    await pick(key, key === "lanternTraceRead" ? "Follow the light" : "She was here first");
    await pick(key, "Unfold the Garden");
    assert.equal((await readQuest(key)).beat.title, first.beat.title);
  }
  console.log("PASS: optional entry, supported phone choices, pause, restart, scope, full mystery, recovery, replay, 15 unique notes.");
}
play().catch(error => { console.error(error); process.exitCode = 1; });
