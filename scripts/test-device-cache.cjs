'use strict';
// Caching, request batching, and offline Journal sync.
// Run: node scripts/test-device-cache.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..');
const disk = new Map();
const storage = {
  getItem: async key => disk.get(key) ?? null,
  setItem: async (key, value) => { disk.set(key, value); },
  removeItem: async key => { disk.delete(key); },
  getAllKeys: async () => [...disk.keys()],
  multiRemove: async keys => { for (const key of keys) disk.delete(key); },
};

function load(filename, extraRequire) {
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(compiled.diagnostics.length, 0, filename);
  const exports = {};
  new Function('exports', 'require', compiled.outputText)(exports, name => {
    if (name === '@react-native-async-storage/async-storage') return { default: storage };
    if (name.startsWith('./') && name.endsWith('.json')) return { default: JSON.parse(fs.readFileSync(path.resolve(path.dirname(filename), name), 'utf8')) };
    if (name.startsWith('./')) return load(path.join(path.dirname(filename), name + '.ts'), extraRequire);
    if (extraRequire) return extraRequire(name, filename);
    throw Error('Unexpected import ' + name + ' from ' + filename);
  });
  return exports;
}

const cache = load(path.join(root, 'app/_lib/deviceCache.ts'));
const net = load(path.join(root, 'app/_lib/connectivity.ts'));
const batch = load(path.join(root, 'app/_lib/profileReadBatch.ts'));
const transcript = load(path.join(root, 'app/_lib/askTranscript.ts'));

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  assert.throws(() => cache.contentCacheKey('student', 'consent'), /Refusing/);
  assert.throws(() => cache.contentCacheKey('student', 'ask-transcript', 'ai-usage'), /Refusing/);
  assert.throws(() => cache.contentCacheKey('student', 'quiz-question', 'purchase-pass'), /Refusing/);
  assert.throws(() => cache.contentCacheKey('student', 'daily-quest-board', 'entitlement'), /Refusing/);
  assert.throws(() => cache.contentCacheKey('student', 'riddle-pair', 'wallet-balance'), /Refusing/);

  const key = cache.contentCacheKey('student', 'ask-transcript');
  await cache.writeContent(key, { answer: 'cached' }, 1000, 1_000);
  assert.deepEqual((await cache.readContent(key, 1_500)).value, { answer: 'cached' });
  assert.equal((await cache.readContent(key, 1_500)).fresh, true);
  const expired = await cache.readContent(key, 3_000);
  assert.equal(expired.fresh, false, 'expired display copy stays available offline');
  assert.equal((await cache.readContent(key, 1_500)).value.answer, 'cached');

  let loads = 0;
  const started = performance.now();
  const shared = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map(() => cache.coalesceRequests('quiz-pack', async () => {
    loads += 1;
    await delay(40);
    return { pack: 'algebra' };
  })));
  const coalescedMs = performance.now() - started;
  assert.equal(loads, 1);
  assert.equal(shared.every(item => item.pack === 'algebra'), true);
  assert.ok(coalescedMs < 120, 'coalesced work took ' + coalescedMs);

  let selects = 0;
  let select = '';
  const batchStarted = performance.now();
  const rows = await Promise.all([
    batch.batchProfileRead('student', 'id, coins', async columns => {
      selects += 1;
      select = columns;
      await delay(40);
      return { data: { id: 'student', coins: 9, island_xp: 4, island_level: 2, ask_memory_limit: 20 }, error: null };
    }),
    batch.batchProfileRead('student', 'island_xp,island_level', async () => { throw Error('second profile read'); }),
    batch.batchProfileRead('student', 'ask_memory_limit', async () => { throw Error('third profile read'); }),
    batch.batchProfileRead('student', 'id', async () => { throw Error('fourth profile read'); }),
  ]);
  const batchedMs = performance.now() - batchStarted;
  assert.equal(selects, 1);
  for (const name of ['coins', 'island_xp', 'island_level', 'ask_memory_limit', 'id']) assert.ok(select.includes(name), select);
  assert.equal(rows[0].data.coins, 9);
  assert.equal(rows[3].data.island_level, 2);

  let chain = Promise.resolve();
  const serialStarted = performance.now();
  await Promise.all([0, 1, 2, 3].map(() => {
    const run = chain.then(() => delay(40));
    chain = run;
    return run;
  }));
  const serialMs = performance.now() - serialStarted;
  assert.ok(serialMs > batchedMs * 2, 'batched ' + batchedMs + ' vs serial ' + serialMs);

  const missStarted = performance.now();
  await delay(40);
  const missMs = performance.now() - missStarted;
  const hitStarted = performance.now();
  await cache.readContent(key, 1_500);
  const hitMs = performance.now() - hitStarted;
  assert.ok(hitMs * 4 < missMs, 'cache hit ' + hitMs + ' vs network ' + missMs);

  await transcript.saveAskTranscript('student', [
    { id: 'q', role: 'user', text: 'What is a verb?' },
    { id: 'a', role: 'assistant', text: 'A verb shows action.', personality: 'encouraging' },
  ]);
  const savedAsk = await transcript.loadAskTranscript('student');
  assert.equal(savedAsk[1].text, 'A verb shows action.');
  assert.equal(JSON.stringify(savedAsk).includes('questions_remaining'), false);
  await transcript.clearAskTranscript('student');
  assert.equal(await transcript.loadAskTranscript('student'), null);

  await cache.writeContent(cache.contentCacheKey('student', 'riddle-pair', '2026-12-08'), { question0: 'one' }, cache.ttlUntilLocalMidnight(new Date('2026-12-08T12:00:00')));
  await cache.writeContent(cache.contentCacheKey('other', 'riddle-pair', '2026-12-08'), { question0: 'keep' }, 60_000);
  await cache.clearOwnerContentCache('student');
  assert.equal(await cache.readContent(cache.contentCacheKey('student', 'riddle-pair', '2026-12-08')), null);
  assert.equal((await cache.readContent(cache.contentCacheKey('other', 'riddle-pair', '2026-12-08'))).value.question0, 'keep');

  await journalOffline();

  console.log([
    'PASS caching and offline sync.',
    'coalesced 8 callers in ' + coalescedMs.toFixed(1) + 'ms with 1 load.',
    'profile reads ' + batchedMs.toFixed(1) + 'ms batched vs ' + serialMs.toFixed(1) + 'ms serial.',
    'content hit ' + hitMs.toFixed(2) + 'ms vs ' + missMs.toFixed(1) + 'ms fetch.',
  ].join(' '));
})().catch(error => { console.error(error); process.exitCode = 1; });

async function journalOffline() {
  const values = new Map();
  const journalStorage = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
    removeItem: async key => { values.delete(key); },
    getAllKeys: async () => [...values.keys()],
    multiRemove: async keys => { for (const key of keys) values.delete(key); },
  };
  let offline = true;
  const remote = new Map();
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'student' } } }, error: null }) },
    async rpc(_name, args) {
      if (offline) return { error: Error('offline') };
      if (args.p_op === 'save') remote.set(args.p_id, { ...args.p_note, id: args.p_id, user_id: 'student' });
      else if (args.p_op === 'delete') remote.delete(args.p_id);
      return { data: { status: 'applied', present: remote.has(args.p_id) }, error: null };
    },
    from() {
      return { select() { return { eq() {
        const page = () => offline ? { data: null, error: Error('offline') } : { data: [...remote.values()], error: null };
        return { gt() { return this; }, order() { return { limit: () => page() }; }, eq() { return { maybeSingle: async () => ({ data: null, error: null }) }; } };
      } }; } };
    },
  };
  const loaded = {};
  function readModule(filename) {
    if (loaded[filename]) return loaded[filename];
    const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    loaded[filename] = exports;
    new Function('exports', 'require', compiled)(exports, name => {
      if (name === 'react-native-get-random-values') return {};
      if (name === '@react-native-async-storage/async-storage') return { default: journalStorage };
      if (name === '../lib/supabase') return { supabase };
      return readModule(path.resolve(path.dirname(filename), name + '.ts'));
    });
    return exports;
  }
  const store = readModule(path.join(root, 'app/_lib/journalStorage.ts'));
  const model = readModule(path.join(root, 'app/_lib/journalModel.ts'));
  const link = readModule(path.join(root, 'app/_lib/connectivity.ts'));
  let retry;
  link.whenBackOnline(() => { retry = store.syncJournal('student'); });
  const note = model.makeJournalNote('Field note', 'Written on the train.');
  const saved = await store.saveJournalNote('student', note);
  assert.equal(saved.notes.length, 1);
  assert.equal(saved.pending, 1);
  const failed = await store.syncJournal('student');
  assert.equal(failed.syncFailed, true);
  assert.equal(failed.notes[0].body, 'Written on the train.');
  assert.equal(remote.size, 0);
  offline = false;
  link.noteTransportSuccess();
  const synced = await retry;
  assert.equal(synced.syncFailed, false);
  assert.equal(synced.pending, 0);
  assert.equal(remote.get(note.id).body, 'Written on the train.');
}
