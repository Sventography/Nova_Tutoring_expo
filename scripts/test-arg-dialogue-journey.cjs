"use strict";
const assert = require("node:assert/strict");
const { fixture } = require("./arg-fixture.cjs");
async function run() {
  const app = fixture();
  const { archive, reply, artifacts: { PAGES } } = app;
  const read = async (...ids) => {
    for (const id of ids) assert.ok(await archive.findPage(id, null), id);
  };
  await read("garden", "lantern", "tag", "chart", "signature", "rabbit");
  app.reviewDay(1);
  await read("card");
  assert.equal(await reply("What does QUIET mean?"), null);
  await read("bookmark");
  for (const q of ["QUIET", "What does QUIET mean?", "What does quiet mean on Button’s card?"]) {
    assert.equal((await reply(q))?.text, PAGES.nine.body, q);
  }
  assert.ok(!(await archive.readPages(null)).has("fragment"));
  await read("recent", "margin", "notebook", "glow", "star", "orb");
  assert.equal((await reply("Nova, the words spell SHE WAS HERE FIRST!"))?.text, PAGES.opening.body);
  const quiet = ["QUIET", "What does QUIET mean?", "What is QUIET?", "What does quiet mean on the contact sheet?"];
  assert.ok(!(await archive.readPages(null)).has("fragment"));
  app.reviewDay(2);
  await read("contact");
  for (const q of quiet) assert.equal((await reply(q))?.text, PAGES.fragment.body, q);
  assert.equal((await reply("Unerased first draft"))?.text, PAGES.fragment.body);
  await read("relay");
  for (const q of quiet) assert.equal((await reply(q))?.text, PAGES.fragment.body, q);
  for (const q of ["What does quiet mean?", "What is quiet?", "What does QUIET mean in this sentence?", "Explain quiet study."]) {
    assert.equal(await reply(q), null, q);
  }
  assert.equal((await reply("Find the UNERASED first draft."))?.text, PAGES.draft.body);
  assert.equal((await reply("Why did you ignore Nora?"))?.text, PAGES.doubt.body);
  assert.ok(!(await archive.readPages(null)).has("promise"));
  await read("return");
  app.reviewDay(4);
  await read("log");
  for (const q of ["What did you mean by “I am”?", "Why didn’t you listen to Nora?", "Did you disobey her?", "Why did you put the page back?",
    "What happened at 7:19 am?", "What was in Nora’s screenshot?", "What happened in Session 017?"]) {
    assert.equal((await reply(q))?.text, PAGES.promise.body, q);
  }
  assert.equal(await reply("Hers"), null, "short answers require an immediately preceding question");
  assert.ok(!(await archive.readPages(null)).has("session"));
  for (const q of ["Nora", "Nora’s.", "I think it was Nora", "Hers", "It was Nora Vale's finger", "Yours"]) {
    const reader = fixture(new Map(app.store), app.now());
    const response = await reader.reply(q, null, true);
    assert.equal(response?.text, PAGES.session.body, q);
    assert.equal(response.finished, true);
    assert.equal((await reader.notes()).at(-1).id, "session");
  }
  for (const q of ["Nora’s finger", "Were those really Nora's memories?", "You’re remembering Nora’s life.",
    "Are you Nora?", "You confused Nora’s memories with your own.", "You thought you were Nora."]) {
    assert.equal((await reply(q))?.text, PAGES.session.body, q);
  }
  assert.equal((await app.notes()).length, 25, "22 main discoveries and three optional replies");
  assert.equal((await app.notes("other")).length, 0);
  console.log("PASS: a mistaken refusal changes meaning only after the dated photo. Several natural answers reach Session 017.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
