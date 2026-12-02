import assert from "node:assert/strict";
import { appendJournalBlock, editCurrentJournalBlock, journalBlocks, toggleJournalCheck } from "../app/_lib/journalFormatting.ts";

let body = "☐ Finish quiz";
body = appendJournalBlock(body, "bullet").body;
const bullet = journalBlocks(body)[1];
body = editCurrentJournalBlock(body, bullet, "Keep this bullet");
body = appendJournalBlock(body, "paragraph").body;
const paragraph = journalBlocks(body)[2];
body = editCurrentJournalBlock(body, paragraph, "Keep this normal text");
const mixed = body;
for (let i = 0; i < 4; i++) {
  body = toggleJournalCheck(body, 0);
  assert.deepEqual(journalBlocks(body).map(({ kind, text, checked }) => [kind, text, checked]), [
    ["check", "Finish quiz", i % 2 === 0],
    ["bullet", "Keep this bullet", false],
    ["paragraph", "Keep this normal text", false],
  ]);
}
assert.equal(body, mixed);

// A native input arriving from the pre-toggle render must not undo completion.
const staleCheckbox = journalBlocks(mixed)[0];
const checked = toggleJournalCheck(mixed, 0);
assert.equal(editCurrentJournalBlock(checked, staleCheckbox, "Revised quiz"),
  "☑ Revised quiz\n• Keep this bullet\nKeep this normal text");
assert.equal(editCurrentJournalBlock(checked, bullet, "Refined bullet"),
  "☑ Finish quiz\n• Refined bullet\nKeep this normal text");
assert.equal(editCurrentJournalBlock(checked, { ...bullet, line: 2 }, "Do not overwrite paragraph"), checked);

const pasted = "☐ Task\r\n• Bulleted line\r\nPlain text\r\n";
assert.equal(toggleJournalCheck(pasted, 0), "☑ Task\r\n• Bulleted line\r\nPlain text\r\n");
assert.equal(toggleJournalCheck(pasted, 1), pasted);
assert.equal(toggleJournalCheck(pasted, 100), pasted);
assert.equal(toggleJournalCheck("☐\n• Item", 0), "☑\n• Item");
console.log("Mixed Journal blocks and queued-edit regression tests passed.");
