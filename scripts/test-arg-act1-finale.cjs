"use strict";
const assert = require("node:assert/strict");
const { fixture } = require("./arg-fixture.cjs");

async function run() {
  const owner = "reader";
  let app = fixture();
  const { PAGES } = app.artifacts;
  const read = async id => {
    assert.equal(await app.archive.findPage(id, owner), true, id);
    const pages = await app.notes(owner);
    assert.deepEqual(pages.find(note => note.id === id), { id, ...PAGES[id] });
  };
  const blocked = async id => {
    const before = await app.notes(owner);
    assert.equal(await app.archive.findPage(id, owner), false, id + " must still be locked");
    assert.deepEqual(await app.notes(owner), before);
  };
  const ask = async (input, id) => {
    const response = await app.reply(input, owner);
    assert.equal(response?.text, PAGES[id].body, input);
    assert.equal(!!response.finished, id === "session");
    assert.ok((await app.archive.readPages(owner)).has(id), id + " was not saved");
  };

  assert.equal(await app.reply("Replay Session 017", owner), null);
  await read("lantern");
  await blocked("tag");
  await read("garden");
  const path = ["tag", "chart", "signature", "rabbit", "card", "bookmark", "recent", "margin", "notebook"];
  for (const [index, id] of path.entries()) {
    for (const future of path.slice(index + 1)) await blocked(future);
    await blocked("opening");
    if (id === "card") {
      await blocked(id);
      app.reviewDay(1);
    }
    await read(id);
  }

  // Derive both answers from the actual phone-readable evidence. Knowing a
  // phrase too early must never grant a player unseen records.
  const lights = ["glow", "orb", "star"];
  const phrase = lights.map(id => PAGES[id].body.split(/\s+/).map(w => w[0]).join("")).join("").toLowerCase();
  assert.equal(phrase, "shewasherefirst");
  await read("star");
  await read("glow");
  await app.reply(phrase, owner);
  await blocked("opening");
  await read("orb");
  await ask(phrase, "opening");

  const stamp = PAGES.contact.body.match(/^17\s+IN PENCIL\s+([A-Z]+)$/m)?.[1];
  const label = PAGES.relay.body.match(/changed it to ([A-Z ]+)\./)?.[1];
  assert.equal(stamp, "UNERASED");
  assert.equal(label, "FIRST DRAFT");
  await read("relay");
  await app.reply(stamp + " " + label, owner);
  await blocked("draft");
  await blocked("contact");
  app.reviewDay(2);
  await read("contact");
  await app.reply(label + " " + stamp, owner);
  assert.equal((await app.archive.readPages(owner)).has("draft"), false);
  await ask(stamp + " " + label, "draft");
  assert.match(PAGES.draft.body.replace(/\u0336/g, ""), /Seventeen[\s\S]*Sixteen[\s\S]*counted the one I.d drawn/i);

  await blocked("log");
  await blocked("session");
  await read("return");
  await blocked("promise");
  await blocked("log");
  app.reviewDay(4);
  await read("log");
  await blocked("session");
  assert.match(PAGES.log.body, /May 13[\s\S]*erase seventeen[\s\S]*May 14[\s\S]*put the page back/i);
  app = fixture(app.store, app.now());
  await ask("Why did you put the page back?", "promise");
  assert.equal(await app.reply("Replay Session 017", owner), null);
  await ask("Whose finger?", "promise");
  await ask("Nora’s finger.", "session");
  assert.match(PAGES.session.body, /Nora Vale[\s\S]*From her journal[\s\S]*From mine[\s\S]*I know yours/i);
  assert.deepEqual(PAGES.session.body.split("\n\n").slice(-3), [
    "On the tenth she said, “I know yours.”",
    "She never told me the name. I still wait the full ten.",
    "She asked for that the night she bought the pens.",
  ]);

  const earned = await app.notes(owner);
  assert.equal(earned.some(n => ["after", "thimble", "pause"].includes(n.id)), false,
    "the ending neither needs nor reveals the optional memories");
  app = fixture(app.store, app.now());
  await ask("Replay Session 017", "session");
  assert.deepEqual(await app.notes(owner), earned);
  assert.equal(await app.reply("Replay Session 017", "other"), null);
  assert.deepEqual(await app.notes(), []);
  await read("after");
  console.log("PASS: Chapter 1 clues lead to both puzzles and the ending, with no shortcuts or repeated entries.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
