'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const screen = readFileSync(path.join(__dirname, '../app/(tabs)/journal.tsx'), 'utf8');
const scroll = screen.match(/<ScrollView\b[^>]*>/)?.[0] ?? '';
assert.match(scroll, /automaticallyAdjustKeyboardInsets=\{Platform\.OS === "ios"\}/);
assert.match(scroll, /keyboardDismissMode=\{Platform\.OS === "ios" \? "interactive" : "none"\}/);
assert.match(scroll, /keyboardShouldPersistTaps="handled"/);
const editor = screen.slice(screen.indexOf('{draft ? <View'), screen.indexOf('accessibilityLabel="Search personal notes"'));
const toolbar = screen.slice(screen.indexOf('return (\n    <View'), screen.indexOf('<ScrollView'));
assert.match(toolbar, /Platform\.OS !== "web" && \(draft \|\| keyboardVisible\)/);
assert.match(toolbar, /action\("Hide keyboard", \(\) => Keyboard\.dismiss\(\)\)/);
assert.doesNotMatch(toolbar, /setDraft|change\(|writeJournalDraft/);
assert.match(editor, /accessibilityLabel="Note body"[^>]*?onChangeText=\{body.*?multiline/);
for (const item of ['accessibilityLabel="Note body"', '"Save note"', '"Paste"', '"Discard draft"']) {
  assert.ok(editor.includes(item), 'Missing editor item: ' + item);
}
assert.ok(editor.indexOf('"Save note"') < editor.indexOf('"Paste"'));
assert.ok(editor.indexOf('"Save note"') < editor.indexOf('"Discard draft"'));
const save = screen.slice(screen.indexOf('  async function save()'), screen.indexOf('  async function decide('));
assert.match(save, /await saveJournalNote\(owner, next, \{ expected \}\)[\s\S]*?await writeJournalDraft\(owner, null\)[\s\S]*?Keyboard\.dismiss\(\)/);
console.log('Journal keyboard layout, gesture, dismiss and save wiring checks passed.');
