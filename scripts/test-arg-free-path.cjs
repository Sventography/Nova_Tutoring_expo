"use strict";
const assert = require("node:assert/strict");
const { source, fixture } = require("./arg-fixture.cjs");
const screen = source("app/(tabs)/ask.tsx");
const send = screen.split("  const send = useCallback(")[1].split("  const renderItem =")[0];
let last = -1;
for (const token of ["if (await answerFromJournal(userMsg))",
  "if (await blockLiveTutoring())", "if (aiLimitReached)", "if (!isOnline())", "const apiRes = await callAskApi("]) {
  const i = send.indexOf(token);
  assert.ok(i > last, token);
  last = i;
}
const local = screen.split("const answerFromJournal = useCallback(")[1].split("const send = useCallback")[0];
assert.ok(local.includes("resolveArchiveReply(userMsg.text, archiveOwner, answering)"));
const voice = screen.split("const sendVoiceClip =")[1].split("const submitRecording")[0];
const route = voice.indexOf("await answerFromJournal(");
assert.ok(voice.indexOf("if (transcribed.safetyAnswer)") > 0 && voice.indexOf("if (transcribed.safetyAnswer)") < route);
assert.ok(route < voice.indexOf("await callAskApi("));
assert.match(local, /novaIntrusion: true/);
assert.doesNotMatch(local, /onAskQuestion|addIslandXp|callAskApi|presentMeteredAsk/);
assert.match(local, /if \(archive.finished && accountId && accountToken\)[\s\S]*completeArchive/);
assert.ok(screen.includes("disabled={loading || !input.trim()}"));
assert.ok(screen.includes('<ArchiveInk author="nova">{item.text}</ArchiveInk>'));
assert.ok(screen.includes('<PageText id="draft" />'));
assert.ok(source("app/_lib/askTranscript.ts").includes("message.novaIntrusion"));
async function run() {
  const app = fixture();
  let reads = 0;
  const read = app.storage.multiGet;
  app.storage.multiGet = (...args) => { reads++; return read(...args); };
  assert.equal(await app.reply("Explain photosynthesis to me"), null);
  assert.equal(reads, 0);
  await app.archive.findPage("garden", null);
  const before = new Map(app.store);
  app.storage.setItem = async () => { throw Error("disk full"); };
  await assert.rejects(app.reply("What does the garden note mean?"), /disk full/);
  assert.deepEqual(app.store, before);
  assert.equal(await app.reply("Explain photosynthesis to me"), null);
  console.log("PASS: local questions stay free, separate from live tutoring gates and repeatable earnings.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
