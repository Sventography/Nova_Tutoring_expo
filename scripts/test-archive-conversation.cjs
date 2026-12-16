"use strict";
const assert = require("node:assert/strict");
const { fixture } = require("./arg-fixture.cjs");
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
  await open("card", "bookmark", "recent");
  await expect("nine", "Nine seconds?", "What was the third card?");
  await open("margin", "notebook");
  await expect("origin", "Who is Nora?", "Who wrote Nova?", "What happened to Nora Vale?");
  await expect("doubt", "Why didn't you listen to Nora?", "Why did you put the page back?", "Did Nova disobey Nora?");
  await expect("lights", "What do the three lights mean?");
  await study();
  console.log("PASS: direct questions use earned memories, and ordinary lessons stay in tutoring.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
