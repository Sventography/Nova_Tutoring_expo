'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(filename) {
  if (cache.has(filename)) return cache.get(filename);
  const exports = {};
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.equal(output.diagnostics.length,0,filename);
  new Function('exports','require',output.outputText)(exports,name=>{
    if(name==='@react-native-async-storage/async-storage') return {default:{}};
    return load(path.resolve(path.dirname(filename),name+'.ts'));
  });
  cache.set(filename,exports);
  return exports;
}
const m=load(path.join(root,'app/_lib/journalModel.ts'));
const { PAGES, pageIds } = load(path.join(root,'app/_lib/archiveArtifacts.ts'));
const recovered = (pages, state = {}, flags = {}) => m.recoveredNotes(state, { ...flags, pages });
const ids = rows => rows.map(n => n.id);
assert.deepEqual(recovered([]), []);
assert.deepEqual(recovered(['chart','signature','draft','session','after']), [],
  'unearned pages from a partial import cannot expose later clues');
assert.deepEqual(ids(recovered(['garden', 'tag', 'chart'])), ['garden'], 'the tag also requires the lamp');
const early = ['lantern', 'garden', 'tag', 'chart', 'signature'];
assert.deepEqual(ids(recovered([...early, 'chart', 'lantern'])), early, 'deduplicate without reordering');
assert.deepEqual(ids(recovered([...early].reverse())), [...early].reverse(),
  'resolve prerequisites even when an import wrote records out of order');
assert.deepEqual(ids(recovered(['garden', 'glow'], {entryNoteDiscovered:true}, {glowDescriptionRead:true})).sort(),
  ['garden','glow'], 'old and new records can describe the same discovery');
assert.deepEqual(ids(recovered([], {entryNoteDiscovered:true}, {completed:true,draftRestored:true})),
  ['garden'], 'stray legacy flags cannot spoil the ending');
const all = recovered(pageIds);
assert.equal(all.length, pageIds.length);
assert.equal(all.length, 40);
assert.ok(!ids(recovered(pageIds.filter(id => id !== 'thimble'))).includes('pause'),
  'an imported answer without its receipt stays hidden');
for (const note of all) assert.deepEqual(note, { id:note.id, ...PAGES[note.id] });
for (const required of ['glow','orb','star','notebook','contact','relay','return','promise']) {
  const incomplete = recovered(pageIds.filter(id => id !== required));
  assert.ok(!ids(incomplete).includes('session'), required + ' is required for the ending');
  assert.ok(!ids(incomplete).includes('after'));
}
assert.deepEqual(['garden','signature','contact'].map(id => PAGES[id].author), ['nora','nova','record']);

// Compare the page on the object with the Journal copy, using lightweight
// stand-ins for native rendering, local assets, and the transcript toggle.
let fontLoaded = false;
let transcript = false;
function component(name, imports) {
  const fileName = path.join(root, 'app/components', name + '.tsx');
  const {outputText, diagnostics} = ts.transpileModule(fs.readFileSync(fileName,'utf8'), {
    fileName, reportDiagnostics:true,
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
  });
  assert.deepEqual(diagnostics, []);
  const result = {};
  new Function('exports','require',outputText)(result, id => {
    if (id === 'react/jsx-runtime') return require(id);
    if (id === 'react') return {useState: () => [transcript, update => { transcript = update(transcript); }]};
    if (id === 'react-native') return { Text:'Text', View:'View', Image:'Image', Pressable:'Pressable', StyleSheet:{ create:styles => styles } };
    if (id.endsWith('.ttf') || id.endsWith('.png')) return id;
    return imports[id];
  });
  return result;
}
const {ArchiveInk} = component('ArchiveInk', {
  'expo-font':{useFonts: fonts => {
    assert.match(fonts.NoraHand, /ReenieBeanie[.]ttf$/);
    return [fontLoaded];
  }},
});
const {PageText} = component('PaperFold', {
  '../_lib/archiveArtifacts':{PAGES}, './ArchiveInk':{ArchiveInk},
});
function inkFor(id) {
  const page = PageText({id});
  const note = all.find(n => n.id === id);
  assert.equal(page.type, ArchiveInk);
  assert.equal(page.props.children, note.body);
  assert.equal(page.props.author, note.author);
  const text = ArchiveInk(page.props);
  assert.equal(text.props.selectable, true);
  assert.equal(text.props.children, note.body);
  return Object.assign({}, ...text.props.style);
}
assert.equal(inkFor('garden').fontFamily, undefined, 'text stays visible while the local font loads');
fontLoaded = true;
const nora = inkFor('garden'), nova = inkFor('signature'), record = inkFor('contact');
assert.equal(nora.fontFamily, 'NoraHand');
assert.equal(nora.color, '#9f2539');
assert.equal(nova.fontStyle, 'italic');
assert.equal(record.fontFamily, undefined);
assert.equal(new Set([nora.color, nova.color, record.color]).size, 3);
const exchange = PageText({id:'lantern'}).props.children;
assert.deepEqual(exchange.map(line => line.props.author), ['nora','nova']);
assert.equal(exchange.map(line => line.props.children).join('\n\n'), PAGES.lantern.body);
assert.deepEqual(inkFor('thimble'), nora);
assert.deepEqual(inkFor('pause'), nova);
assert.equal(PAGES.pause.title, 'Why the ten seconds?');
assert.doesNotMatch(PAGES.thimble.body, /Give me the whole ten/);
assert.equal(inkFor('bookmark').color, nova.color);
assert.equal(inkFor('kitchen').fontFamily, nora.fontFamily);
assert.match(PAGES.bookmark.body, /against her palm[\s\S]*QUIET[\s\S]*quiz history/);
assert.match(PAGES.kitchen.body, /half a point[\s\S]*after the accident[\s\S]*she still puts the kettle on anyway\./);
const draft = PageText({id:'draft'}).props.children;
assert.deepEqual(draft.map(line => line.props.author), ['nova','nora']);
assert.equal(draft[1].props.children[1].props.style.textDecorationLine, 'line-through');
const photo = PageText({id:'log'}).type;
const [image, toggle] = photo().props.children;
assert.equal(image.props.accessibilityLabel, PAGES.log.body);
toggle.props.onPress();
const lines = photo().props.children[0].map(row => {
  const [stamp, words] = row.props.children;
  assert.equal(words.type, ArchiveInk);
  assert.ok(stamp.props.children.toLowerCase().endsWith(words.props.author));
  return stamp.props.children + '\n' + words.props.children;
});
assert.equal(lines.join('\n\n'), PAGES.log.body, 'the accessible transcript preserves both dates, speakers and words');
const journal = fs.readFileSync(path.join(root,'app/(tabs)/journal.tsx'),'utf8');
assert.match(journal, />Clues<\/Text>/);
const list = journal.match(/recovered\.map\(note => \(([\s\S]*?)\)\)}/)?.[1];
assert.ok(list, 'Journal renders discovered pages');
assert.ok(list.includes("<PageText id={note.id} />"));
assert.doesNotMatch(list, /<Pressable|action\(|tools\(|<PaperFold|onPress=/, 'clues are a read-only list');

assert.notEqual(m.journalStorageKey('a'),m.journalStorageKey('b'));
assert.notEqual(m.journalStorageKey('a'),m.journalStorageKey(null));
const a=m.makeJournalNote('Biology','Cell division','Science'),b=m.makeJournalNote('History');
b.pinned=true;
assert.deepEqual(m.matchingNotes([a,b],'').map(n=>n.title),['History','Biology']);
assert.deepEqual(m.matchingNotes([a,b],'science').map(n=>n.title),['Biology']);
assert.ok(!m.noteHtml({title:'<script>',body:'<img src=x onerror=alert(1)>'}).includes('<script>'));
assert.ok(m.noteHtml({title:'<script>',body:'x'}).includes('&lt;script&gt;'));
const copy=m.buildJournalCopy('discovery','film-cut','T'.repeat(200),'B'.repeat(20),'S'.repeat(100));
assert.equal(copy.id,'discovery-film-cut');
assert.equal(copy.title.length,160);
assert.equal(copy.subject.length,80);
assert.equal(m.buildJournalCopy('discovery','film-cut','Title','Body').id,copy.id);
assert.equal(m.buildJournalCopy('discovery','y','   ','body').title,'Untitled note');
const studioNote = { ...m.makeJournalNote('Portrait lighting', 'A saved Night Studio lesson stays readable.', 'Night Studio'), id: 'night-studio-photo-1' };
assert.deepEqual(m.matchingNotes([studioNote], '').map(n => n.id), ['night-studio-photo-1']);
assert.equal(m.noteText(studioNote).includes('saved Night Studio lesson'), true);
console.log('PASS: clue prerequisites, matching paper and Journal ink, unique records, account keys, search, pinning, HTML escaping.');

const formatted = m.noteHtml({title:'Study plan',body:'## Read <chapter>\n☑ First item\n☐ Second item'});
assert.match(formatted, /<h2>Read &lt;chapter&gt;<\/h2>/);
assert.match(formatted, /<div>☑ <s>First item<\/s><\/div>/);
assert.match(formatted, /<div>☐ Second item<\/div>/);
assert.ok(!formatted.includes('## Read'));
