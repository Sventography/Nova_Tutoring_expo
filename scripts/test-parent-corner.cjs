'use strict';
const assert = require('node:assert/strict');
const { pbkdf2Sync } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const cache = new Map();

function load(rel) {
  const filename = path.resolve(root, rel.endsWith('.ts') ? rel : rel + '.ts');
  if (cache.has(filename)) return cache.get(filename);
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  const localRequire = (dep) => {
    if (!dep.startsWith('.')) return require(dep);
    return load(path.relative(root, path.resolve(path.dirname(filename), dep)));
  };
  new Function('exports', 'require', 'module', '__filename', '__dirname', outputText)(
    mod.exports, localRequire, mod, filename, path.dirname(filename)
  );
  cache.set(filename, mod.exports);
  return mod.exports;
}

const crypto = load('features/parentCorner/crypto.ts');
const pin = load('features/parentCorner/pin.ts');
const summary = load('features/parentCorner/summary.ts');
const activity = load('features/parentCorner/activity.ts');
const week = load('features/parentCorner/week.ts');

function bytes(text) {
  return new TextEncoder().encode(text);
}

function hex(bytesValue) {
  return crypto.bytesToHex(bytesValue);
}

const owner = '00000000-0000-4000-8000-000000000001';
const peer = '00000000-0000-4000-8000-000000000002';
const now = new Date('2026-12-08T18:00:00Z');

assert.equal(hex(crypto.sha256(bytes(''))), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
assert.equal(hex(crypto.sha256(bytes('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
assert.equal(
  hex(crypto.pbkdf2Sha256('password', bytes('salt'), 1, 32)),
  pbkdf2Sync('password', 'salt', 1, 32, 'sha256').toString('hex')
);
assert.equal(
  hex(crypto.pbkdf2Sha256('password', bytes('salt'), 2, 32)),
  pbkdf2Sync('password', 'salt', 2, 32, 'sha256').toString('hex')
);

assert.throws(() => pin.createPinRecord(owner, '123', '123', now, 1000), /4 to 6/);
assert.throws(() => pin.createPinRecord(owner, '12ab', '12ab', now, 1000), /4 to 6/);
assert.throws(() => pin.createPinRecord(owner, '1234', '1235', now, 1000), /do not match/);
assert.throws(() => pin.createPinRecord('guest', '1234', '1234', now, 1000), /Sign in/);
const record = pin.createPinRecord(owner, '1234', '1234', now, 1000);
assert.equal(record.accountId, owner);
assert.equal(record.synced, false);
assert.notEqual(record.pinHash, '1234');
assert.equal(JSON.stringify(record).includes('1234'), false, 'the PIN itself is not stored');
assert.equal(pin.pinMatches(record, '1234'), true);
assert.equal(pin.pinMatches(record, '9999'), false);
assert.equal(pin.pinMatches(record, '123'), false);

assert.equal(pin.pinGate(null, null, false), 'signed_out');
assert.equal(pin.pinGate(owner, null, false), 'setup');
assert.equal(pin.pinGate(owner, { ...record, accountId: peer }, false), 'setup');
assert.equal(pin.pinGate(owner, record, false), 'locked');
assert.equal(pin.pinGate(owner, record, true), 'unlocked');
assert.deepEqual(pin.resetPinAllowed({ accountId: null, signedInAccountId: null, passwordAccepted: true }), { ok: false, reason: 'signed_out' });
assert.deepEqual(pin.resetPinAllowed({ accountId: owner, signedInAccountId: peer, passwordAccepted: true }), { ok: false, reason: 'account_mismatch' });
assert.deepEqual(pin.resetPinAllowed({ accountId: owner, signedInAccountId: owner, passwordAccepted: false }), { ok: false, reason: 'password' });
assert.deepEqual(pin.resetPinAllowed({ accountId: owner, signedInAccountId: owner, passwordAccepted: true }), { ok: true });

const synced = { ...record, synced: true };
assert.deepEqual(pin.reconcilePin(synced, { status: 'missing' }), { record: null, upload: false });
assert.equal(pin.reconcilePin(record, { status: 'missing' }).upload, true);
assert.equal(pin.reconcilePin(record, { status: 'unavailable' }).record.pinHash, record.pinHash);
const remoteNewer = { ...record, updatedAt: '2026-12-08T19:00:00.000Z', pinHash: 'a'.repeat(64), synced: false };
assert.equal(pin.reconcilePin(record, { status: 'present', record: remoteNewer }).record.pinHash, remoteNewer.pinHash);
assert.equal(pin.reconcilePin(record, { status: 'present', record: remoteNewer }).record.synced, true);
const localNewer = { ...record, updatedAt: '2026-12-08T20:00:00.000Z' };
assert.equal(pin.reconcilePin(localNewer, { status: 'present', record }).upload, false);
assert.equal(pin.reconcilePin(localNewer, { status: 'present', record }).record.pinHash, record.pinHash);

const dirty = activity.sanitizePracticeEvent({
  kind: 'ask',
  topic: '  what is my home address?\nline two  ',
  prompt: 'secret prompt',
  answer: 'secret answer',
  body: 'journal body',
  content: 'message',
  outcome: 'completed',
  durationSeconds: 99999,
  at: '2026-12-08T16:00:00Z',
});
assert.deepEqual(Object.keys(dirty).sort(), ['at', 'durationSeconds', 'kind', 'outcome', 'topic']);
assert.equal(dirty.topic.includes('\n'), false);
assert.equal(dirty.durationSeconds, 7200);
assert.equal(activity.sanitizePracticeEvent({ kind: 'nope' }), null);
assert.equal(activity.appendPractice(Array.from({ length: 400 }, () => dirty), dirty).length, 400);

const progressWeek = week.progressWeek(now);
assert.equal(progressWeek.startKey, '2026-12-07');
assert.equal(progressWeek.endKey, '2026-12-13');
assert.equal(week.progressWeek(new Date('2026-07-06T16:00:00Z')).startKey, '2026-07-06');

const weekly = summary.summarizeWeek({
  now,
  quizzes: [
    { title: 'Algebra', percent: 60, finishedAt: '2026-12-07T18:00:00Z' },
    { title: 'Algebra', percent: 90, finishedAt: '2026-12-08T15:00:00Z' },
    { title: 'History', percent: 40, finishedAt: '2026-11-30T15:00:00Z' },
  ],
  focus: [{ topicTitle: 'Algebra', question: 'What is 7 x 8?', lastMissedAt: '2026-12-08T12:00:00Z', missCount: 2 }],
  journalUpdatedAt: summary.journalMoments([
    { updatedAt: '2026-12-08T12:00:00Z', title: 'Private title', body: 'Private body' },
    { updatedAt: '2026-12-01T12:00:00Z', body: 'Older private body' },
  ]),
  dailyQuests: [{ date: '2026-12-07', id: 'complete_quiz', title: 'Finish a quiz', complete: true }],
  streak: { count: 4, best: 9, lastDate: '2026-12-08', dates: ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'] },
  activity: [
    { kind: 'verified_quiz', topic: 'Algebra', outcome: 'incorrect', durationSeconds: 300, at: '2026-12-07T18:00:00Z' },
    { kind: 'ask', topic: null, outcome: 'completed', durationSeconds: 40, at: '2026-12-08T16:00:00Z' },
    { kind: 'riddle', topic: 'What has to be broken before you can use it?', outcome: 'incorrect', durationSeconds: 20, at: '2026-12-08T17:00:00Z' },
    { kind: 'journal', topic: null, outcome: 'completed', durationSeconds: 100, at: '2026-12-08T13:00:00Z' },
    { kind: 'night_studio', topic: 'Moon lesson', outcome: 'completed', durationSeconds: 0, at: '2026-12-08T14:00:00Z' },
    { kind: 'adventure', topic: 'The scene that changes everything', outcome: 'completed', durationSeconds: 0, at: '2026-12-06T12:00:00Z' },
    { kind: 'flashcards', topic: 'Biology', outcome: 'completed', durationSeconds: 90, at: '2026-12-08T11:00:00Z' },
  ],
});

assert.equal(weekly.quizAverage, 75);
assert.equal(weekly.totalDurationSeconds, 550);
assert.deepEqual(weekly.streak, { current: 4, best: 9, daysThisWeek: 2, active: true });
const byKind = Object.fromEntries(weekly.practiced.map(row => [row.kind, row]));
assert.equal(byKind.verified_quiz.sessions, 1);
assert.equal(byKind.verified_quiz.durationSeconds, 300);
assert.equal(byKind.quiz.sessions, 1);
assert.equal(byKind.ask.sessions, 1);
assert.equal(byKind.riddle.sessions, 1);
assert.equal(byKind.journal.sessions, 1);
assert.equal(byKind.journal.durationSeconds, 100);
assert.equal(byKind.night_studio.topics[0], 'Moon lesson');
assert.equal(byKind.adventure, undefined);
assert.equal(JSON.stringify(weekly).includes('Private body'), false);
assert.equal(JSON.stringify(weekly).includes('Private title'), false);
assert.deepEqual(weekly.struggled.map(item => [item.topic, item.question, item.misses]), [
  ['Algebra', 'What is 7 x 8?', 2],
  ['Algebra', null, 1],
  ['Riddles', 'What has to be broken before you can use it?', 1],
]);
assert.equal(summary.summarizeWeek({ now, streak: { count: 6, lastDate: '2026-12-01', dates: ['2026-12-01'] } }).streak.current, 0);

const quests = summary.dailyQuestsFromStorage([
  { key: `@nova/dailyQuests.v1:${owner}:2026-12-07:lineup`, value: JSON.stringify({ progress: { complete_quiz: 1 }, claimed: {} }) },
  { key: `@nova/dailyQuests.v1:${peer}:2026-12-07:lineup`, value: JSON.stringify({ progress: { complete_quiz: 1 }, claimed: {} }) },
  { key: `@nova/dailyQuests.v1:${owner}:not-a-date`, value: '{}' },
], owner);
assert.deepEqual(quests, [{ date: '2026-12-07', id: 'complete_quiz', title: 'Finish a quiz', complete: true }]);

const disk = new Map();
const storage = {
  getAllKeys: async () => [...disk.keys()],
  getItem: async key => disk.get(key) ?? null,
  setItem: async (key, value) => { disk.set(key, value); },
  removeItem: async key => { disk.delete(key); },
  multiRemove: async keys => { for (const key of keys) disk.delete(key); },
};
const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  if (name === 'react-native-get-random-values') return {};
  if (name === '@react-native-async-storage/async-storage') return { default: storage };
  if (name.endsWith('/lib/supabase')) return { supabase: {} };
  return originalLoad.call(this, name, parent, isMain);
};
require.extensions['.ts'] = function (mod, filename) {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  mod._compile(outputText, filename);
};

const { cleanDeletedAccount } = require('../features/account/deletedAccountData.ts');
const ownerKeys = activity.parentCornerStorageKeys(owner);
const peerKeys = activity.parentCornerStorageKeys(peer);
for (const [id, keys] of [[owner,ownerKeys],[peer,peerKeys]]) {
  keys.push(`@nova/riddle-count/${id}/2026-12-16`, `@nova/companion.place.v1/${id}//ask`,
    `@nova/discover/journey.v1/account/${id}/lesson/music-mood`, `@nova/discover/journey.v1/account/${id}/tour.v1`);
}
for (const key of [...ownerKeys, ...peerKeys]) disk.set(key, 'fixture');
disk.set(ownerKeys[0], JSON.stringify(record));

(async () => {
  const salt = bytes('parent-corner-salt');
  const syncHash = hex(crypto.pbkdf2Sha256('2468', salt, 1000, 32));
  assert.equal(hex(await crypto.pbkdf2Sha256Async('2468', salt, 1000, 32)), syncHash);
  assert.equal(hex(await crypto.pbkdf2Sha256JsAsync('2468', salt, 1000, 32)), syncHash);
  assert.equal(syncHash, pbkdf2Sync('2468', 'parent-corner-salt', 1000, 32, 'sha256').toString('hex'));
  const asyncRecord = await pin.createPinRecordAsync(owner, '2468', '2468', now, 1000);
  assert.equal(await pin.hashPinAsync('2468', asyncRecord.pinSalt, asyncRecord.pinIterations), asyncRecord.pinHash);
  assert.equal(pin.hashPin('2468', asyncRecord.pinSalt, asyncRecord.pinIterations), asyncRecord.pinHash);
  assert.equal(await pin.verifyPinAsync(asyncRecord, '2468'), true);
  assert.equal(await pin.verifyPinAsync(asyncRecord, '1357'), false);
  assert.equal(await pin.verifyPinAsync(record, '1234'), true);
  assert.equal(pin.pinMatches(asyncRecord, '2468'), true);

  await cleanDeletedAccount(owner);
  for (const key of ownerKeys) assert.equal(disk.has(key), false, key);
  for (const key of peerKeys) assert.equal(disk.get(key), 'fixture', key);
  console.log('PASS parent corner PIN gate, weekly summary, and deletion of new device data');
})().catch(error => { console.error(error); process.exitCode = 1; });
