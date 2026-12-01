'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(name, imports) {
  const source = fs.readFileSync(path.join(__dirname, '../app/_lib', name + '.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
  }, reportDiagnostics: true});
  assert.equal(compiled.diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0);
  const loaded = {exports: {}};
  new Function('require', 'module', 'exports', compiled.outputText)(dependency => {
    assert.ok(Object.hasOwn(imports, dependency), 'Unexpected dependency: ' + dependency);
    return imports[dependency];
  }, loaded, loaded.exports);
  return loaded.exports;
}

const wallet = load('guestWallet', {});
const {
  advanceDiscoveryStreak, discoveryOpenedKey, discoveryStreakKey, emptyDiscoveryStreak,
  localDateKey, normalizeDiscoveryStreak, readDiscoveryProgress, recordDiscoveryOpen,
  shiftLocalDate, surpriseDiscovery, visibleDiscoveryStreak,
} = load('discoveryEngagement', {
  './guestWallet': wallet,
  '../../features/storage/withStorageLock': load('../../features/storage/withStorageLock', {}),
});
const today = '2026-11-29';
const allowed = new Set(['a', 'b', 'c']);
const a = 'fixture-A', b = 'fixture-B';
const catalog = [...allowed].map(id => ({id}));
const initial = {count: 1, lastDate: today};

function checkCalendar() {
  assert.equal(localDateKey(new Date(2026, 0, 1, 0, 5)), '2026-01-01');
  assert.equal(shiftLocalDate('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftLocalDate('2024-03-01', -1), '2024-02-29');
  assert.deepEqual(advanceDiscoveryStreak(emptyDiscoveryStreak(), today), {changed: true, state: initial});
  assert.deepEqual(advanceDiscoveryStreak(initial, today), {changed: false, state: initial});
  const next = advanceDiscoveryStreak(initial, '2026-11-30').state;
  assert.deepEqual(next, {count: 2, lastDate: '2026-11-30'});
  assert.deepEqual(advanceDiscoveryStreak(next, today), {changed: false, state: next});
  assert.equal(advanceDiscoveryStreak(initial, '2026-12-01').state.count, 1);
  assert.equal(visibleDiscoveryStreak(initial, '2026-11-30'), 1);
  assert.equal(visibleDiscoveryStreak(initial, '2026-12-01'), 0);
  assert.deepEqual(normalizeDiscoveryStreak({count: 4.8, lastDate: today, coinsAwarded: 5}), {count: 4, lastDate: today});
  assert.deepEqual(normalizeDiscoveryStreak({count: -2, lastDate: 'nope'}), emptyDiscoveryStreak());
  assert.throws(() => advanceDiscoveryStreak(initial, '11/29/2026'));
  assert.equal(surpriseDiscovery(catalog, new Set(['a']), () => 0).id, 'b');
  assert.equal(surpriseDiscovery(catalog, allowed, () => 1).id, 'c');
  assert.equal(surpriseDiscovery([], allowed, () => 0), undefined);
}

async function checkStorage() {
  const receipt = {walletVersion: 1, value: 42, discovery: {count: 3, lastDate: '2026-11-28', coinsAwarded: 5}};
  const values = new Map([
    [wallet.GUEST_COINS_KEY, '37'],
    [wallet.GUEST_META_KEY, JSON.stringify(receipt)],
    ['@nova/coins:user:' + a, '93'],
    ['@nova/coins:user:' + b, '11'],
  ]);
  const originals = new Map(values);
  const allowedWrites = new Set([null, a, b].flatMap(owner => [discoveryOpenedKey(owner), discoveryStreakKey(owner)]));
  const reads = [];
  let interrupt;
  const storage = {
    async getItem(key) { reads.push(key); return values.get(key) ?? null; },
    async setItem(key, value) {
      assert.ok(allowedWrites.has(key), 'Discover attempted to write outside progress: ' + key);
      if (key === interrupt) { interrupt = undefined; throw Error('interrupted local write'); }
      values.set(key, value);
    },
  };
  const read = owner => readDiscoveryProgress(storage, owner, allowed);
  const open = (owner, id, day = today) => recordDiscoveryOpen(storage, owner, id, allowed, day, () => true);

  assert.deepEqual((await read(null)).streak, {count: 3, lastDate: '2026-11-28'}, 'recover an old guest streak without correcting or erasing the wallet');
  assert.deepEqual((await open(null, 'a')).streak, {count: 4, lastDate: today});
  await open(null, 'b');
  assert.deepEqual(await read(null), {streak: {count: 4, lastDate: today}, opened: ['a', 'b']});
  reads.length = 0;
  assert.deepEqual(await read(a), {streak: emptyDiscoveryStreak(), opened: []});
  interrupt = discoveryStreakKey(a);
  await assert.rejects(open(a, 'c'), /interrupted/);
  await open(a, 'c');
  assert.deepEqual(await read(a), {streak: initial, opened: ['c']}, 'retry after interrupted write records one lesson and day');
  assert.deepEqual((await open(a, 'a', '2026-11-30')).streak, {count: 2, lastDate: '2026-11-30'});
  assert.deepEqual((await read(b)), {streak: emptyDiscoveryStreak(), opened: []});
  // The streak was already committed when saving the opened-ID list fails.
  interrupt = discoveryOpenedKey(b);
  await assert.rejects(open(b, 'b'), /interrupted/);
  await Promise.all([open(b, 'b'), open(b, 'c'), open(b, 'b')]);
  assert.deepEqual(await read(b), {streak: initial, opened: ['b', 'c']});
  const before = new Map(values);
  await assert.rejects(open(b, 'unknown'), /Unknown discovery/);
  await assert.rejects(recordDiscoveryOpen(storage, b, 'a', allowed, today, () => false), /session changed/);
  assert.deepEqual(values, before, 'invalid opens and queued requests from a former owner leave storage untouched');
  assert.ok(reads.every(key => key === discoveryOpenedKey(a) || key === discoveryStreakKey(a) ||
    key === discoveryOpenedKey(b) || key === discoveryStreakKey(b)), 'signed learners must not read guest data or wallets');
  for (const [key, value] of originals) assert.equal(values.get(key), value, 'preserve ' + key);
  assert.deepEqual(await read(null), {streak: {count: 4, lastDate: today}, opened: ['a', 'b']});
}

checkCalendar();
checkStorage().then(() => console.log('PASS device-local dates, Surprise, isolated owner streaks, interrupted-write retry and untouched wallets.'))
  .catch(error => { console.error(error); process.exitCode = 1; });
