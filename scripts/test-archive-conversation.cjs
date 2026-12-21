"use strict";
const assert = require("node:assert/strict");
const { fixture } = require("./arg-fixture.cjs");
async function missedAnswers() {
  const app = fixture();
  const { PAGES } = app.artifacts;
  const who = "returning reader";
  const cursor = "What does the cursor clue mean?";
  const page = "Why did you put the page back?";
  const pointer = "What happened when the pointer stopped?";
  const breakfast = "What did Nora ask at breakfast?";
  await app.archive.findPage("garden", null);
  for (const question of [pointer, breakfast]) assert.equal(await app.reply(question), null);
  // A returning reader missed two replies before the separate pause existed.
  for (const id of app.artifacts.pageIds) {
    if (!["light", "doubt", "pause"].includes(id)) await app.state.saveLeaf(id, who);
  }
  const reader = fixture(app.store, app.now());
  reader.reviewDay(1);
  const ask = async (q, id) => {
    const result = await reader.reply(q, who);
    assert.equal(result?.text, PAGES[id].body, q);
    assert.equal(result.finished, false, q);
  };
  const before = await reader.notes(who);
  assert.ok(before.some(n => n.id === "session"));
  await ask("What do the three lights mean?", "lights");
  await ask("What did you mean by ‘I am’?", "promise");
  assert.deepEqual(await reader.notes(who), before);
  await ask(cursor, "light");
  await ask(page, "doubt");
  await ask(cursor, "lights");
  await ask(page, "promise");
  await ask(pointer, "light");
  await ask(breakfast, "doubt");
  const legacy = await fixture(app.store, reader.now()).notes(who);
  assert.deepEqual(legacy.map(n => n.id), [...before.map(n => n.id), "light", "doubt"]);
  assert.equal(legacy.length, 39);
  reader.reviewDay(1);
  await ask("Why the ten seconds?", "pause");
  assert.deepEqual(await fixture(app.store, reader.now()).notes(who),
    [...legacy, { id: "pause", ...PAGES.pause }]);
  assert.deepEqual((await reader.notes()).map(n => n.id), ["garden"]);
}
async function run() {
  const app = fixture();
  const { reply, notes, artifacts: { PAGES }, archive } = app;
  const open = async (...ids) => {
    for (const id of ids) assert.ok(await archive.findPage(id, null), id);
  };
  const expect = async (id, ...questions) => {
    for (const q of questions) {
      const response = await reply(q);
      assert.equal(response?.text, PAGES[id].body, q);
      assert.equal(PAGES[id].author, "nova");
      assert.equal((await notes()).filter(row => row.id === id).length, 1);
    }
  };
  const ordinary = [
    "How do telescopes count stars?", "Tell me about counting in base 17", "What do rabbits eat?",
    "What made me choose the wrong answer?", "My first draft of this essay is below. Can you give feedback?",
    "What did you get wrong?", "Help me with Focus Practice", "Why is the White Rabbit late in Alice in Wonderland?",
    "Where is the lantern festival held?", "What do the initials DNA stand for?", "What is 7 + 19?", "What is a button?", "What is a cursor?", "What is a chart?", "What is a star chart?",
    "Explain 7/19 as a percentage", "What happened on May 13, 1940?", "Can you summarize the screenshot?",
    "What does the conversation in Romeo and Juliet reveal?", "How do I make a star chart for science?",
    "What are the clues in this reading comprehension question?", "Why did Nora disobey Torvald in A Doll’s House?",
    "What is half a point?", "How do I sew a knot?", "Who are you?", "What is memory?",
    "Nora has seven apples and gives away three. How many are left?", "Can you define a context clue?",
    "What happened when the pointer stopped in this program?", "What did Nora ask at breakfast in chapter 3?",
    "Why ten seconds in a minute?", "Why do you count to ten in boxing?", "How far does light travel in 10 seconds?",
  ];
  const study = async () => {
    const before = await notes();
    for (const q of ordinary) assert.equal(await reply(q), null, q);
    assert.deepEqual(await notes(), before);
  };
  await study();
  for (const q of ["What does this clue mean?", "Nora’s Last Lantern", "She was here first", "Replay session 017"]) {
    assert.equal(await reply(q), null, "no discovery yet");
  }
  await open("lantern");
  await expect("glint", "What’s up with the lantern keychain?", "Nora's Last Lantern", "What does this clue mean?");
  await open("glow");
  await expect("light", "What does the cursor clue mean?", "Some halos endure.");
  await open("garden");
  await expect("earth", "What does the note under the flowers mean?", "The garden note", "What is this clue on the island?",
    "Tell me about the clue I found", "What does this clue mean?", "I found a clue", "Who is N.V.?");
  assert.equal(await reply("Who signed the chart?", "someone else"), null);
  assert.ok(!(await archive.readPages(null)).has("chart"));
  await open("tag", "chart");
  await expect("imprint", "Who signed the chart?", "What does N.V. stand for?", "What is the seventeenth star?");
  await open("signature", "rabbit");
  await expect("seam", "What's up with the white rabbit?", "Who is Button?");
  assert.equal(await reply("Why the ten seconds?"), null, "an unopened receipt cannot answer");
  await open("thimble");
  await study();
  const reader = fixture(app.store, app.now() + 1);
  const before = await reader.notes();
  assert.ok(!before.some(n => n.id === "pause"), "the receipt alone cannot reveal Nova’s answer");
  for (const q of ["Why the ten seconds?", "Nova, why 10 seconds?", "Why did Nora make you wait ten seconds?"]) {
    const answer = await reader.reply(q);
    assert.equal(answer?.text, PAGES.pause.body);
    assert.match(answer.text, /After the accident[\s\S]*Give me the whole ten\.[\s\S]*I still do\.$/);
    assert.equal(answer.finished, false);
    assert.equal(await reader.reply(q, "other"), null);
  }
  assert.deepEqual(await fixture(app.store, reader.now()).notes(),
    [...before, { id: "pause", ...PAGES.pause }], "repeat questions save one new entry");
  app.reviewDay(1);
  await open("card", "bookmark", "recent");
  await expect("nine", "Nine seconds?", "What was the third card?");
  await open("margin", "notebook");
  await expect("origin", "Who is Nora?", "Who wrote Nova?", "What happened to Nora Vale?");
  await expect("doubt", "Why didn't you listen to Nora?", "Why did you put the page back?", "Did Nova disobey Nora?");
  await expect("lights", "What do the three lights mean?");
  await study();
  await missedAnswers();
  const fresh = fixture();
  const unknownNora = await fresh.reply("Who was Nora?");
  assert.match(unknownNora?.text ?? "", /quieter trail|she was here first/i);
  assert.doesNotMatch(unknownNora?.text ?? "", /Nora Vale was here first|accident|Session 017/i);
  assert.match((await fresh.reply("Who is Nora?"))?.text ?? "", /quieter trail|she was here first/i);
  assert.match((await fresh.reply("Tell me about Nora"))?.text ?? "", /quieter trail|she was here first/i);
  assert.match((await fresh.reply("Nora Vale"))?.text ?? "", /quieter trail|she was here first/i);
  assert.equal(await fresh.reply("Tell me about Nora’s notebook"), null);
  await fresh.archive.findPage("garden", null);
  await fresh.archive.findPage("lantern", null);
  await fresh.archive.findPage("tag", null);
  await fresh.archive.findPage("chart", null);
  await fresh.archive.findPage("signature", null);
  await fresh.archive.findPage("rabbit", null);
  await fresh.archive.findPage("card", null);
  await fresh.archive.findPage("bookmark", null);
  await fresh.archive.findPage("recent", null);
  await fresh.archive.findPage("margin", null);
  const knownNora = await fresh.reply("Who was Nora?");
  assert.match(knownNora?.text ?? "", /Nora Vale/);
  assert.match(knownNora?.text ?? "", /wrong answer|white rabbit|N\.V\./);
  assert.doesNotMatch(knownNora?.text ?? "", /accident|Session 017 closed/i);
  for (const id of ["notebook", "glow", "orb", "star", "opening", "contact", "relay", "draft", "return", "log", "promise", "session"]) {
    assert.ok(await fresh.archive.findPage(id, null), id);
  }
  const revealedNora = await fresh.reply("Who is Nora Vale?");
  assert.match(revealedNora?.text ?? "", /Nora Vale was here first/);
  assert.match(revealedNora?.text ?? "", /lived them/);
  console.log("PASS: direct questions use earned memories, and ordinary lessons stay in tutoring.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
