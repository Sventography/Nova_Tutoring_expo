"use strict";
const assert = require("node:assert/strict");
const { fixture } = require("./arg-fixture.cjs");

const alice = "reader/one";
const bob = "reader%2Fone";
const ids = async (app, owner) => (await app.notes(owner)).map(n => n.id);
const paperKey = (state, id, owner) => state.argScopeKey("@nova/arg/paper/v1/" + id, owner);

async function concurrentSaves() {
  const app = fixture();
  const { archive, storage, store, state } = app;
  const events = [];
  const stop = archive.onPaperChanged(owner => events.push(owner));
  const write = storage.setItem;
  storage.setItem = async (key, value) => {
    await new Promise(resolve => setImmediate(resolve));
    await write(key, value);
  };
  const taps = [[alice, "garden"], [alice, "lantern"], [alice, "garden"], [bob, "garden"], [null, "orb"]];
  assert.ok((await Promise.all(taps.map(([owner, id]) => archive.findPage(id, owner)))).every(Boolean));
  assert.equal(events.filter(v => v === alice).length, 2, "duplicate taps should not notify twice");
  assert.equal(events.filter(v => v === bob).length, 1);
  assert.equal(events.filter(v => v === null).length, 1);
  assert.deepEqual((await ids(app, alice)).sort(), ["garden", "lantern"]);
  assert.deepEqual(await ids(app, bob), ["garden"]);
  assert.deepEqual(await ids(app, null), ["orb"]);

  storage.setItem = async () => { throw Error("device full"); };
  await assert.rejects(archive.findPage("tag", alice), /device full/);
  assert.equal(events.length, 4, "unsaved evidence must not notify");
  assert.equal(await archive.findPage("chart", alice), false);
  storage.setItem = write;
  assert.equal(await archive.findPage("tag", alice), true);
  stop();
  assert.equal(await archive.findPage("chart", alice), true);
  assert.equal(events.length, 5);
  const replay = fixture(store);
  assert.deepEqual(await replay.notes(alice), await app.notes(alice));
  const before = new Map(store);
  await replay.archive.findPage("garden", alice);
  assert.deepEqual(store, before, "rereading cannot reorder the Journal");
  await state.clearArgOwner(alice);
  assert.deepEqual(await ids(app, alice), []);
  assert.deepEqual(await ids(app, bob), ["garden"]);
  assert.deepEqual(await ids(app, null), ["orb"]);
}

async function legacy() {
  const app = fixture();
  const { state, store } = app;
  // Old, unscoped keys must not be attributed to the active reader.
  store.set(state.ARG_ENTRY_NOTE_DISCOVERED_KEY, "1");
  assert.deepEqual(await ids(app, null), []);
  const save = key => store.set(state.argScopeKey(key, alice), "1");
  save("@nova/arg/intro.v1");
  save("@nova/arg/session-017-closed.v1");
  save(state.ARG_ACT1_COMPLETE_KEY);
  assert.deepEqual(await ids(app, alice), []);
  for (const key of [
    state.ARG_ENTRY_NOTE_DISCOVERED_KEY, state.ARG_SEVENTEENTH_STAR_DISCOVERED_KEY,
    state.ARG_NV_DISCOVERED_KEY, state.ARG_WHITE_RABBIT_DISCOVERED_KEY,
    state.ARG_FOCUS_NOTE_DISCOVERED_KEY, state.ARG_LIBRARY_NOTEBOOK_UNLOCKED_KEY,
    state.ARG_LIBRARY_NOTEBOOK_DISCOVERED_KEY,
  ]) save(key);
  assert.deepEqual(await ids(app, alice), ["garden", "chart", "signature", "rabbit", "margin", "notebook"]);
  save("@nova/arg/lantern-copy.v1");
  save("@nova/arg/lantern-copy-read.v1");
  assert.deepEqual((await ids(app, alice)).slice(-3), ["opening", "contact", "relay"]);
  save("@nova/arg/first-draft.v1");
  const finished = await ids(app, alice);
  assert.ok(finished.includes("session"));
  for (const id of ["lantern", "tag", "card", "bookmark", "recent", "return", "log", "promise"]) {
    assert.ok(finished.includes(id), "finished Chapter 1 players still receive " + id);
  }
  assert.equal((await app.reply("Replay Session 017", alice)).finished, true);
  assert.deepEqual(await ids(app, bob), []);
  assert.deepEqual(await ids(app, null), []);
}

async function guestImport() {
  const app = fixture();
  const { state, archive, store, storage } = app;
  store.set(state.argScopeKey("@nova/arg/intro.v1"), "1");
  assert.equal(await state.canImportGuestDiscoveries(alice), false);
  for (const invalid of ["", "0", "-1", "bad", "Infinity"]) {
    store.set(paperKey(state, "garden", null), invalid);
    assert.equal(await state.canImportGuestDiscoveries(alice), false, invalid);
    assert.deepEqual(await ids(app, null), []);
  }
  await state.saveLeaf("chart", null);
  assert.equal(await state.canImportGuestDiscoveries(alice), false, "stray chart is ineligible");
  await archive.findPage("glow", null);
  assert.equal(await state.canImportGuestDiscoveries(alice), true);
  for (const id of ["garden", "lantern", "tag"]) assert.equal(await archive.findPage(id, alice), true);
  const events = [];
  const stop = archive.onPaperChanged(owner => events.push(owner));
  const write = storage.setItem;
  storage.setItem = async (key, value) => {
    if (key === paperKey(state, "glow", alice)) throw Error("import interrupted");
    return write(key, value);
  };
  await assert.rejects(state.importGuestDiscoveries(alice), /import interrupted/);
  assert.equal(await state.canImportGuestDiscoveries(bob), false);
  storage.setItem = write;
  assert.equal(await state.importGuestDiscoveries(alice), true);
  assert.equal(await state.importGuestDiscoveries(bob), false);
  stop();
  assert.deepEqual(events, [alice]);
  assert.deepEqual((await ids(app, alice)).sort(), ["garden", "glow", "lantern", "tag"],
    "the receiving account cannot supply missing prerequisites for an invalid guest chart");
  assert.deepEqual(await ids(app, null), ["glow"]);
  assert.deepEqual(await ids(app, bob), []);
}

async function discoveryUnlocks() {
  const app = fixture();
  const read = async (...ids) => {
    for (const id of ids) assert.ok(await app.archive.findPage(id, null), id);
  };
  await read("garden", "lantern", "tag", "chart", "signature", "rabbit");
  assert.equal(await app.archive.paperStatus("card", null), "ready");
  await read("card", "bookmark", "recent", "margin", "notebook", "orb", "star", "glow");
  assert.ok(await app.reply("She was here first."));
  await read("relay");
  assert.equal(await app.archive.paperStatus("contact", null), "ready");
  await read("contact");
  assert.ok(await app.reply("UNERASED FIRST DRAFT"));
  await read("return");
  assert.equal(await app.archive.paperStatus("log", null), "ready");
  await read("log");
  assert.ok(await app.reply("What did you mean by I am?"));
  assert.equal((await app.reply("Nora's finger")).finished, true);
  assert.equal((await app.notes()).length, 22);
  const hidden = fixture().archive;
  assert.equal(typeof hidden.paperStatus, "function");
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "app/_lib/hiddenArchive.ts"), "utf8");
  assert.doesNotMatch(source, /setDate|days|due/);
}

async function run() {
  const { archive, artifacts } = fixture();
  const all = artifacts.pageIds;
  assert.deepEqual(all.filter(id => archive.canFind(id, new Set())).sort(),
    ["garden", "glow", "lantern", "orb", "star"]);
  const found = archive.foundPages({}, { pages: [...all].reverse() });
  assert.deepEqual([...found], [...all].reverse(), "restored pages retain their discovery order");
  for (const id of all) {
    assert.ok(artifacts.PAGES[id].body.trim());
    assert.ok(["nora", "nova", "record"].includes(artifacts.PAGES[id].author));
  }
  const required = ["garden", "lantern", "tag", "chart", "signature", "rabbit", "card", "bookmark",
    "recent", "margin", "notebook", "glow", "orb", "star", "opening", "contact", "relay", "draft",
    "return", "log", "promise"];
  for (const missing of required) {
    const partial = archive.foundPages({}, { pages: all.filter(id => id !== missing) });
    assert.equal(partial.has("session"), false, "stale ending must not bypass " + missing);
    assert.equal(partial.has("after"), false);
  }
  for (const first of ["glow", "orb", "star"]) assert.ok(archive.canFind("light", new Set([first])));
  assert.ok(archive.canFind("glint", new Set(["lantern"])));
  assert.deepEqual([...archive.foundPages({}, { pages: ["chart", "session", "orb", "orb"] })], ["orb"]);
  await concurrentSaves();
  await legacy();
  await guestImport();
  await discoveryUnlocks();
  console.log("PASS: discovery unlocks, concurrency, restart, write failure, migration, account isolation and explicit guest import.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
