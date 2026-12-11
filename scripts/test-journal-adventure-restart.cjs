'use strict';
// Real screen hooks + real persistence modules; native hosts and network are fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '..');
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise(r => setImmediate(r));
let owner = 'fixture-a', readGate, failRead = false, failRemove = false, failWrite = false, writeGate;
const disk = new Map();
const storage = {
  async getItem(key) {
    const snapshot = disk.get(key) ?? null;
    if (key.endsWith('/draft')) {
      if (readGate) await readGate.promise;
      if (failRead) throw Error('fixture read failure');
    }
    return snapshot;
  },
  async setItem(key, value) { if (writeGate) await writeGate.promise; if (failWrite) throw Error('fixture write failure'); disk.set(key, value); },
  async removeItem(key) { if (failRemove && key.endsWith('/draft')) throw Error('fixture disk failure'); disk.delete(key); },
};
const native = {
  ...Object.fromEntries(['ActivityIndicator','Pressable','ScrollView','Text','TextInput','View'].map(n => [n,n])),
  Platform: { OS: 'ios' }, StyleSheet: { create: x => x, hairlineWidth: 1 },
  Keyboard: { addListener: () => ({ remove() {} }), dismiss() {} },
};
const args = {
  getArgDiscoveryState: async () => ({}), getArchiveFlags: async () => ({}),
  canImportGuestDiscoveries: async () => false,
};
const mocks = {
  'react': React, 'react/jsx-runtime': require('react/jsx-runtime'), 'react-native': native,
  '@react-native-async-storage/async-storage': storage, 'react-native-get-random-values': {},
  'expo-router': { useLocalSearchParams: () => ({}), useFocusEffect: cb => React.useEffect(cb, [cb]) },
  'expo-font': { useFonts: () => [true] }, 'expo-print': {}, 'expo-clipboard': {}, 'expo-sharing': {},
};
function runtime() {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    const req = name => {
      if (name in mocks) return mocks[name];
      if (/context\/ThemeContext$/.test(name)) return { useTheme: () => ({ tokens: {} }) };
      if (/context\/UserContext$/.test(name)) return { useUser: () => ({ ready: true, session: owner ? { user: { id: owner } } : null }) };
      if (/utils\/argState$/.test(name)) return args;
      if (/lib\/supabase$/.test(name)) return { supabase: { auth: { getSession: async () => { throw Error('fixture offline'); } } } };
      if (/\/connectivity$/.test(name)) return { noteTransportFailure() {}, noteTransportSuccess() {} };
      if (/usePracticeSession$/.test(name)) return { usePracticeSession() {} };
      if (/companionActivity$/.test(name)) return { emitCompanionActivity() {} };
      if (/\.ttf$/.test(name)) return 1;
      if (name.startsWith('.')) {
        const base = path.resolve(path.dirname(file), name);
        const found = [base, base+'.ts', base+'.tsx'].find(f => fs.existsSync(f) && fs.statSync(f).isFile());
        if (found) return load(found);
      }
      throw Error('Unexpected fixture import: '+name);
    };
    new Function('require','module','exports',code)(req,module,module.exports);
    return module.exports;
  }
  return {
    Journal: load(path.join(root,'app/(tabs)/journal.tsx')).default,
    Adventure: load(path.join(root,'app/components/LearningAdventure.tsx')).default,
    model: load(path.join(root,'app/_lib/journalModel.ts')),
    store: load(path.join(root,'app/_lib/journalStorage.ts')),
    adventureModel: load(path.join(root,'app/_lib/adventureModel.ts')),
    checkpoints: load(path.join(root,'features/discover/adventureCheckpoint.ts')),
  };
}
const text = n => typeof n === 'string' ? n : n.children.map(text).join('');
function button(tree, label) { return tree.root.findAllByType('Pressable').find(n => text(n) === label); }
async function press(tree, label) {
  const b = button(tree,label); assert.ok(b, 'Missing button: '+label); assert.ok(!b.props.disabled,'Disabled: '+label);
  await act(async () => { b.props.onPress(); await tick(); });
}
async function mount(Component, props = {}) { let tree; await act(async () => { tree = create(React.createElement(Component,props)); await tick(); }); return tree; }
async function close(tree) { await act(async () => tree.unmount()); }
const cases = [];
async function test(name, fn) {
  try { await fn(); cases.push(name); console.log('PASS '+name); }
  catch (e) { console.error('FAIL '+name+'\n'+e.stack); process.exitCode = 1; }
  finally { readGate = undefined; failRead = failRemove = failWrite = false; writeGate = undefined; }
}
(async () => {
  await test('draft cannot be overwritten while cold-start recovery is delayed', async () => {
    disk.clear(); owner = 'fixture-a'; const r = runtime();
    const note = r.model.makeJournalNote('Recovered reply','Private reply from A');
    await r.store.writeJournalDraft(owner,note); readGate = deferred();
    const tree = await mount(r.Journal);
    try {
      assert.equal(button(tree,'New note').props.disabled,true);
      await act(async () => { readGate.resolve(); await tick(); });
      assert.equal(tree.root.findByProps({accessibilityLabel:'Note title'}).props.value,note.title);
      assert.equal((await r.store.readJournalDraft(owner)).body,note.body);
    } finally { readGate.resolve(); await close(tree); }
  });
  await test('failed draft read preserves disk and offers retry before editing', async () => {
    disk.clear(); const r = runtime(); const note = r.model.makeJournalNote('Do not overwrite','Reply');
    await r.store.writeJournalDraft(owner,note); failRead = true;
    const tree = await mount(r.Journal);
    try {
      assert.equal(button(tree,'New note').props.disabled,true);
      assert.ok(button(tree,'Retry loading draft'));
      failRead = false; await press(tree,'Retry loading draft');
      assert.equal(tree.root.findByProps({accessibilityLabel:'Note title'}).props.value,note.title);
    } finally { await close(tree); }
  });
  await test('failed discard keeps editor open; successful discard stays deleted after restart', async () => {
    disk.clear(); let r = runtime(); const note = r.model.makeJournalNote('Discard test','Recoverable');
    await r.store.writeJournalDraft(owner,note); let tree = await mount(r.Journal);
    try {
      failRemove = true; await press(tree,'Discard draft');
      assert.equal(tree.root.findByProps({accessibilityLabel:'Note title'}).props.value,note.title);
      assert.equal((await r.store.readJournalDraft(owner)).body,note.body);
      failRemove = false; await press(tree,'Discard draft');
      assert.equal(await r.store.readJournalDraft(owner),null);
    } finally { await close(tree); }
    r = runtime(); tree = await mount(r.Journal);
    try { assert.equal(tree.root.findAllByProps({accessibilityLabel:'Note title'}).length,0); }
    finally { await close(tree); }
  });
  await test('checklist edit survives full screen and persistence-module restart', async () => {
    disk.clear(); let r = runtime();
    const note = r.model.makeJournalNote('Checklist','☐ First\n☐ Second'); await r.store.saveJournalNote(owner,note);
    let tree = await mount(r.Journal);
    await act(async () => { tree.root.findAllByProps({accessibilityRole:'checkbox'})[1].props.onPress(); await tick(); });
    await close(tree); r = runtime(); tree = await mount(r.Journal);
    try {
      assert.deepEqual(tree.root.findAllByProps({accessibilityRole:'checkbox'}).map(n=>n.props.accessibilityState.checked),[false,true]);
      assert.equal((await r.store.loadJournalLocal(owner)).notes[0].body,'☐ First\n☑ Second');
    } finally { await close(tree); }
  });
  await test('switching A to B to guest never shows another owner draft; A restores after restart', async () => {
    disk.clear(); const r = runtime(); owner = 'fixture-a';
    await r.store.writeJournalDraft(owner,r.model.makeJournalNote('A only','Secret A'));
    const tree = await mount(r.Journal);
    try {
      for (const next of ['fixture-b',null]) {
        owner = next; await act(async () => { tree.update(React.createElement(r.Journal)); await tick(); });
        assert.equal(tree.root.findAllByProps({accessibilityLabel:'Note title'}).length,0);
        assert.equal(await r.store.readJournalDraft(next),null);
      }
    } finally { await close(tree); }
    owner = 'fixture-a'; const fresh = runtime(); const reopened = await mount(fresh.Journal);
    try { assert.equal(reopened.root.findByProps({accessibilityLabel:'Note title'}).props.value,'A only'); }
    finally { await close(reopened); }
  });
  await test('a late draft recovery from A cannot populate B after switching accounts', async () => {
    disk.clear(); const r = runtime(); owner = 'fixture-a';
    await r.store.writeJournalDraft(owner,r.model.makeJournalNote('A delayed','Secret A'));
    await r.store.writeJournalDraft('fixture-b',r.model.makeJournalNote('B delayed','Secret B'));
    readGate = deferred(); const tree = await mount(r.Journal);
    try {
      owner = 'fixture-b';
      await act(async () => { tree.update(React.createElement(r.Journal)); await tick(); });
      assert.equal(tree.root.findAllByProps({accessibilityLabel:'Note title'}).length,0);
      await act(async () => { readGate.resolve(); await tick(); });
      assert.equal(tree.root.findByProps({accessibilityLabel:'Note title'}).props.value,'B delayed');
      assert.equal((await r.store.readJournalDraft('fixture-a')).body,'Secret A');
    } finally { readGate.resolve(); await close(tree); }
  });
  await test('Adventure choice and feedback survive restart; owner checkpoints and replay stay isolated', async () => {
    disk.clear(); let r = runtime(); const adventure = r.adventureModel.ADVENTURES[0];
    const props = { owner:'fixture-a',adventure,onExit() {},onComplete() { throw Error('Unexpected completion'); },completed:false,saving:false,ready:true,saveStatus:'',onRetryLoad() {} };
    let tree = await mount(r.Adventure,props);
    await press(tree,adventure.scenes[adventure.start].choices[0].label); await close(tree);
    r = runtime(); tree = await mount(r.Adventure,props);
    try {
      assert.ok(button(tree,'Continue the story'));
      assert.equal((await r.checkpoints.readAdventure(adventure,r.checkpoints.adventureKey('fixture-a',adventure.id))).selected,0);
      for (const next of ['fixture-b',null]) {
        const other = await mount(r.Adventure,{...props,owner:next});
        try { assert.equal(button(other,'Continue the story'),undefined); }
        finally { await close(other); }
      }
      await press(tree,'Continue the story');
    } finally { await close(tree); }
    r = runtime(); tree = await mount(r.Adventure,props);
    try {
      const saved = await r.checkpoints.readAdventure(adventure,r.checkpoints.adventureKey('fixture-a',adventure.id));
      assert.equal(saved.run.steps.length,1); assert.equal(saved.selected,null);
      assert.equal(saved.run.sceneId,adventure.scenes[adventure.start].choices[0].next);
    } finally { await close(tree); }
    await r.checkpoints.clearAdventureOwner('fixture-a');
    assert.equal((await runtime().checkpoints.readAdventure(adventure,r.checkpoints.adventureKey('fixture-a',adventure.id))).run.steps.length,0);
  });
  await test('Adventure failed save offers retry and an in-flight save cannot appear on another owner screen', async () => {
    disk.clear(); const r = runtime(); const adventure = r.adventureModel.ADVENTURES[0];
    let completions = 0;
    const props = { owner:'fixture-a',adventure,onExit() {},onComplete() { completions++; },completed:false,saving:false,ready:true,saveStatus:'',onRetryLoad() {} };
    let tree = await mount(r.Adventure,props);
    const label = adventure.scenes[adventure.start].choices[0].label;
    failWrite = true; await press(tree,label);
    assert.equal(button(tree,'Continue the story'),undefined,'failed choice must not look saved');
    assert.equal(disk.has(r.checkpoints.adventureKey('fixture-a',adventure.id)),false);
    failWrite = false; writeGate = deferred(); await press(tree,label);
    assert.equal(button(tree,label).props.disabled,true);
    await close(tree); tree = await mount(r.Adventure,{...props,owner:'fixture-b'});
    try {
      await act(async () => { writeGate.resolve(); await tick(); });
      assert.equal(button(tree,'Continue the story'),undefined);
      assert.equal((await r.checkpoints.readAdventure(adventure,r.checkpoints.adventureKey('fixture-b',adventure.id))).selected,null);
      assert.equal((await runtime().checkpoints.readAdventure(adventure,r.checkpoints.adventureKey('fixture-a',adventure.id))).selected,0);
      assert.equal(completions,0);
      await r.checkpoints.saveAdventure(r.checkpoints.adventureKey('fixture-b',adventure.id),r.adventureModel.startAdventure(adventure),1);
      await r.checkpoints.clearAdventureOwner('fixture-a');
      assert.equal((await r.checkpoints.readAdventure(adventure,r.checkpoints.adventureKey('fixture-b',adventure.id))).selected,1);
    } finally { writeGate.resolve(); await close(tree); }
  });
  console.log(`${cases.length}/8 restart and isolation scenarios passed`);
})().catch(e => { console.error(e); process.exitCode = 1; });
