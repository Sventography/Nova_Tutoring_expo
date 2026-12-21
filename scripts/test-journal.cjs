'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname,'..');
const values = new Map();
const storage = {
  getItem: async k => values.get(k) ?? null,
  multiGet: async keys => keys.map(k => [k, values.get(k) ?? null]),
  setItem: async (k,v) => { values.set(k,v); },
  removeItem: async k => { values.delete(k); },
  multiRemove: async keys => { keys.forEach(k => values.delete(k)); },
};
let owner = 'a', offline = false, hideSelect = false, calls = 0;
const remote = new Map();
const cursors = new Map();
let dropMutationReply = false;
let rpcAvailable = true;
let interceptPage;
let failedUpsertId;
let failPointRead = false;
let writes = 0;
const supabase = {
  auth: { getSession: async () => ({data:{session:{user:{id:owner}}},error:null}) },
  async rpc(name, args) {
    assert.equal(name, 'nova_apply_journal_mutation');
    calls++;
    if (!rpcAvailable || offline || args.p_id === failedUpsertId) return {error: Error('RPC unavailable')};
    assert.equal(args.p_owner, owner);
    const durable = JSON.parse(values.get(model.journalStorageKey(owner)));
    const intent = durable.pending.find(p => p.id === args.p_id);
    assert.equal(intent.client, args.p_client);
    assert.equal(intent.sequence, args.p_sequence);
    assert.equal(intent.mutation, args.p_mutation);
    const clientKey = owner + '/' + args.p_client;
    const noteKey = owner + '/' + args.p_id;
    const last = cursors.get(clientKey) ?? {sequence:0};
    const replay = last.sequence === args.p_sequence && last.mutation === args.p_mutation;
    const applied = args.p_op !== 'confirm' && args.p_sequence > last.sequence;
    if (applied) {
      writes++;
      cursors.set(clientKey, {sequence:args.p_sequence, mutation:args.p_mutation});
      if (args.p_op === 'save') remote.set(noteKey, {...args.p_note, id: args.p_id, user_id: owner});
      else if (args.p_op === 'delete') remote.delete(noteKey);
      else assert.fail('unexpected mutation');
    }
    if (dropMutationReply) {
      dropMutationReply = false;
      throw Error('response lost after commit');
    }
    return {data: {status: applied ? 'applied' : replay || args.p_op === 'confirm' ? 'replayed' : 'conflict', present: remote.has(noteKey)}, error: null};
  },
  from(table) {
    assert.equal(table,'journal_notes');
    calls++;
    const fail = () => offline ? {error:Error('offline')} : null;
    return {
      select() {
        return {eq(field,uid) { assert.equal(field,'user_id'); assert.equal(uid,owner);
          let afterId = null;
          function readPage(start, count) {
            if (fail()) return fail();
            if (hideSelect) return { data: [], error: null };
            const page = [...remote.values()]
              .filter(row => row.user_id === uid && (afterId === null || row.id.localeCompare(afterId) > 0))
              .sort((a,b) => a.id.localeCompare(b.id)).slice(start, start + count);
            return interceptPage ? interceptPage(page, start === 0 && afterId === null) : { data: page, error: null };
          }
          return {
            gt(field, id) { assert.equal(field, 'id'); afterId = id; return this; },
            order(field) {
              assert.equal(field, 'id');
              return {
                range: (start, end) => readPage(start, end - start + 1),
                limit: count => readPage(0, count),
              };
            },
            eq(field,id) {
              assert.equal(field,'id');
              return {async maybeSingle() {
                if (failPointRead) return { data: null, error: Error('point read interrupted') };
                return { data: remote.get(uid + '/' + id) ?? null, error: null };
              }};
            },
          };
        }};
      },
    };
  }
};
const cache = new Map();
let reviewOffset = 0;
class Clock extends Date {
  static now() { return Date.now() + reviewOffset; }
}
function load(filename) {
  if(cache.has(filename))return cache.get(filename);
  const m = {};
  const source=fs.readFileSync(filename,'utf8');
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.equal(compiled.diagnostics.length,0,filename);
  new Function('Date','exports','require',compiled.outputText)(Clock,m,name=>{
    if(name==='react-native-get-random-values') return {};
    if(name==='@react-native-async-storage/async-storage')return {default:storage};
    if(name==='../lib/supabase')return {supabase};
    return load(path.resolve(path.dirname(filename),name+'.ts'));
  });
  cache.set(filename,m);
  return m;
}
const model=load(path.join(root,'app/_lib/journalModel.ts'));
const store=load(path.join(root,'app/_lib/journalStorage.ts'));
const args=load(path.join(root,'app/utils/argState.ts'));

// Relaunch the JavaScript runtime with the same device storage and server.
function restartJournal() {
  cache.clear();
  // Node 24's global LockManager outlives the simulated runtime. A real page
  // teardown releases its Web Lock; isolate the restarted module from that
  // abandoned lock while keeping module-level serialization under test.
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  if (descriptor?.configurable && globalThis.navigator?.locks) {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  }
  return load(path.join(root, 'app/_lib/journalStorage.ts'));
}

async function restartDuringRead() {
  owner = 'restart';
  const saved = { ...model.makeJournalNote('Local copy', 'First version'), id: 'shared' };
  const other = { ...saved, title: 'Another note', id: 'other' };
  await store.commitJournalNote(owner, other);
  await store.saveJournalNote(owner, saved);

  // Halt the old runtime after the upsert and before the confirmation read returns.
  let enteredRead;
  const paused = new Promise(resolve => { enteredRead = resolve; });
  const serverKey = owner + '/' + saved.id;
  interceptPage = page => {
    if (!remote.has(serverKey)) return { data: page, error: null };
    enteredRead();
    return new Promise(() => {}); // The discarded runtime never resumes.
  };
  const interrupted = store.syncJournal(owner);
  await Promise.race([paused, interrupted.then(() => assert.fail('expected a read after the upsert'))]);
  const fresh = restartJournal();
  const beforeRetry = await fresh.loadJournalLocal(owner);
  assert.equal(beforeRetry.pending, 1, 'restart during read must recover the pending upload');
  assert.equal(beforeRetry.notes.find(n => n.id === saved.id).body, saved.body);
  const writesBeforeRetry = writes;

  // A filtered read omits the copy but contains an edit and an addition from device B.
  const editedOther = { ...remote.get(owner + '/other'), title: 'Edited on B' };
  remote.set(owner + '/other', editedOther);
  remote.set(owner + '/new', { ...editedOther, id: 'new', title: 'Added on B' });
  interceptPage = page => ({ data: page.filter(row => row.id !== saved.id), error: null });
  const missing = await fresh.syncJournal(owner);
  assert.equal(missing.syncFailed, true);
  assert.equal(missing.pending, 1);
  assert.equal(missing.notes.find(n => n.id === saved.id).body, saved.body);
  assert.equal(missing.notes.find(n => n.id === 'other').title, 'Edited on B');
  assert.equal(missing.notes.find(n => n.id === 'new').title, 'Added on B');

  // An older list snapshot from a fast device clock cannot confirm different content.
  interceptPage = page => ({ data: page.map(row => row.id === saved.id
    ? { ...row, body: 'Previous version', updated_at: '2099-01-01T00:00:00Z' } : row), error: null });
  const stale = await fresh.syncJournal(owner);
  assert.equal(stale.pending, 1);
  assert.equal(stale.notes.find(n => n.id === saved.id).body, saved.body);

  // A genuine intervening edit from a slow device clock wins once verified.
  const slowClock = new Date(Date.parse(saved.updatedAt) - 60_000).toISOString();
  remote.set(serverKey, { ...remote.get(serverKey), body: 'Newer edit on B', updated_at: slowClock });
  interceptPage = undefined;
  failPointRead = true;
  const uncertain = await fresh.syncJournal(owner);
  assert.equal(uncertain.syncFailed, true);
  assert.equal(uncertain.pending, 1);
  assert.equal(uncertain.notes.find(n => n.id === saved.id).body, saved.body);
  failPointRead = false;
  const confirmed = await fresh.syncJournal(owner);
  assert.equal(remote.get(serverKey).body, 'Newer edit on B');
  assert.equal(confirmed.notes.find(n => n.id === saved.id).body, 'Newer edit on B');
  assert.equal(confirmed.pending, 0);
  assert.equal(confirmed.syncFailed, false);
  assert.equal(writes, writesBeforeRetry, 'retrying a delivered upload must only read');
  remote.delete(serverKey);
  assert.ok(!(await fresh.syncJournal(owner)).notes.some(n => n.id === saved.id),
    'a subsequent authoritative read must honor a deletion on B');
}

async function interruptSecondPage() {
  owner = 'paged';
  const saved = { ...model.makeJournalNote('Paged copy', 'Recover this'), id: 'a-first' };
  await store.saveJournalNote(owner, saved);
  for (let i = 0; i < 200; i++) {
    const id = 'page-' + i;
    remote.set(owner + '/' + id, { ...saved, id, user_id: owner, created_at: saved.createdAt, updated_at: saved.updatedAt });
  }
  let secondPageAttempts = 0;
  interceptPage = (page, firstPage) => {
    if (firstPage) return { data: page, error: null };
    secondPageAttempts++;
    return { data: null, error: Error('read interrupted') };
  };
  const failed = await store.syncJournal(owner);
  assert.equal(secondPageAttempts, 1);
  assert.equal(failed.syncFailed, true);
  assert.deepEqual(failed.notes.map(n => n.id), [saved.id], 'a partial snapshot cannot replace the device cache');
  const fresh = restartJournal();
  assert.equal((await fresh.loadJournalLocal(owner)).pending, 1,
    'a save on page one must stay pending when page two fails');
  interceptPage = () => ({ data: null, error: null });
  const unreadable = await fresh.syncJournal(owner);
  assert.equal(unreadable.syncFailed, true);
  assert.equal(unreadable.pending, 1);
  assert.deepEqual(unreadable.notes.map(n => n.id), [saved.id]);
  interceptPage = undefined;
  const recovered = await fresh.syncJournal(owner);
  assert.equal(recovered.pending, 0);
  assert.equal(recovered.syncFailed, false);
  assert.equal(recovered.notes.length, 201);
  assert.equal(new Set(recovered.notes.map(n => n.id)).size, 201);
}

async function deleteBetweenPages() {
  owner = 'moving-pages';
  const note = model.makeJournalNote('Shared note');
  for (let i = 0; i <= 200; i++) {
    const id = 'note-' + String(i).padStart(3, '0');
    remote.set(owner + '/' + id, { ...note, id, user_id: owner, created_at: note.createdAt, updated_at: note.updatedAt });
  }
  assert.equal((await store.syncJournal(owner)).notes.length, 201);
  await store.saveJournalNote(owner, { ...note, id: 'note-000', title: 'Edited locally' });
  interceptPage = (page, firstPage) => {
    if (firstPage) {
      // B deletes the last row of page one after the server has already read it.
      assert.equal(page.at(-1).id, 'note-199');
      assert.equal(remote.delete(owner + '/note-199'), true);
    }
    return { data: page, error: null };
  };
  const updated = await store.syncJournal(owner);
  interceptPage = undefined;
  assert.equal(updated.syncFailed, false);
  assert.equal(updated.pending, 0);
  assert.equal(updated.notes.find(n => n.id === 'note-000').title, 'Edited locally');
  assert.ok(updated.notes.some(n => n.id === 'note-200'),
    'deleting a row on the previous page cannot hide a surviving note');

  const refreshed = await restartJournal().syncJournal(owner);
  assert.equal(refreshed.notes.length, 200);
  assert.ok(!refreshed.notes.some(n => n.id === 'note-199'));
  assert.ok(refreshed.notes.some(n => n.id === 'note-200'));
}

async function interruptedBatch() {
  owner = 'batch';
  const first = { ...model.makeJournalNote('First note', 'Local text'), id: 'first' };
  const second = { ...first, id: 'second' };
  // Resume an existing v1 queue written before read confirmations were tracked.
  const notes = [first, second];
  values.set(model.journalStorageKey(owner), JSON.stringify({
    notes, pending: notes.map(note => ({ id: note.id, op: 'save', note })),
  }));
  failedUpsertId = second.id;
  const failed = await store.syncJournal(owner);
  assert.equal(failed.syncFailed, true);
  assert.ok(remote.has('batch/first'));
  assert.ok(!remote.has('batch/second'));
  const fresh = restartJournal();
  assert.equal((await fresh.loadJournalLocal(owner)).pending, 2, 'both intents survive the failed batch');
  const firstRow = remote.get('batch/first');
  const newer = new Date(Date.parse(first.updatedAt) + 60_000).toISOString();
  remote.set('batch/first', { ...firstRow, body: 'Later edit on B', updated_at: newer });
  failedUpsertId = undefined;
  const writesBeforeRetry = writes;
  // PostgREST can return the same instant with six fractional digits and a UTC offset.
  interceptPage = page => ({ data: page.map(row => ({
    ...row,
    created_at: row.created_at.replace('Z', '000+00:00'),
    updated_at: row.updated_at.replace('Z', '000+00:00'),
  })), error: null });
  const complete = await fresh.syncJournal(owner);
  assert.equal(complete.pending, 0);
  assert.equal(complete.syncFailed, false);
  assert.equal(complete.notes.find(n => n.id === 'first').body, 'Later edit on B');
  assert.equal(complete.notes.find(n => n.id === 'second').body, second.body);
  assert.equal(writes - writesBeforeRetry, 1, 'only the failed mutation needs another upload');
  interceptPage = undefined;
}

async function deleteDuringRecovery() {
  owner = 'delete-recovery';
  const saved = { ...model.makeJournalNote('Remove me', 'Only on my account'), id: 'same-id' };
  hideSelect = true;
  await store.commitJournalNote(owner, saved);
  hideSelect = false;
  const staleRow = remote.get(owner + '/' + saved.id);
  assert.ok(staleRow, 'upsert reached server before delete');
  await store.deleteJournalNote(owner, saved.id);
  interceptPage = () => ({ data: [staleRow], error: null });
  const stale = await store.syncJournal(owner);
  assert.deepEqual(stale.notes, [], 'a stale read must not resurrect a locally deleted note');
  assert.equal(stale.pending, 1);
  const fresh = restartJournal();
  assert.equal((await fresh.loadJournalLocal(owner)).pending, 1);
  interceptPage = undefined;
  // Another account uses the same ID. Its data and the guest copy stay independent.
  const oldOwner = owner;
  owner = 'b';
  const before = calls;
  assert.equal((await fresh.syncJournal(oldOwner)).syncFailed, true);
  await fresh.syncJournal(null);
  assert.equal(calls, before);
  assert.equal(remote.get('b/same-id').title, 'B');
  assert.equal((await fresh.loadJournalLocal(null)).notes.find(n => n.id === saved.id).title, 'Guest');
  owner = oldOwner;
  const deleted = await fresh.syncJournal(owner);
  assert.deepEqual(deleted.notes, []);
  assert.equal(deleted.pending, 0);
  assert.equal(deleted.syncFailed, false);
  assert.equal(remote.has(owner + '/' + saved.id), false);

  // If device B recreates the same ID after a successful delete, keep its later version.
  await fresh.commitJournalNote(owner, saved);
  await fresh.deleteJournalNote(owner, saved.id);
  interceptPage = () => ({ data: [staleRow], error: null });
  assert.equal((await fresh.syncJournal(owner)).pending, 1);
  const writesBeforeRetry = writes;
  remote.set(owner + '/' + saved.id, { ...staleRow, body: 'Recreated on B' }); // Equal timestamp.
  interceptPage = undefined;
  const recreated = await restartJournal().syncJournal(owner);
  assert.equal(recreated.pending, 0);
  assert.equal(recreated.syncFailed, false);
  assert.equal(recreated.notes.find(n => n.id === saved.id).body, 'Recreated on B');
  assert.equal(writes, writesBeforeRetry, 'confirmation must not delete the new version');
}

async function restartAfterServerCommit() {
  for (const peerOp of ['edit', 'delete', 'recreate']) {
    owner = 'dropped-' + peerOp;
    const note = model.makeJournalNote('Original');
    const key = owner + '/' + note.id;
    if (peerOp === 'recreate') {
      await store.commitJournalNote(owner, note);
      await store.deleteJournalNote(owner, note.id);
    } else {
      await store.saveJournalNote(owner, note);
    }
    dropMutationReply = true;
    const uncertain = await store.syncJournal(owner);
    assert.equal(uncertain.syncFailed, true);
    assert.equal(uncertain.pending, 1);
    const before = writes;
    if (peerOp === 'delete') remote.delete(key);
    else remote.set(key, { id: note.id, user_id: owner, title: 'Peer version', body: '', subject: '',
      pinned: false, created_at: note.createdAt, updated_at: note.updatedAt });
    const recovered = await restartJournal().syncJournal(owner);
    assert.equal(recovered.syncFailed, false);
    assert.equal(recovered.pending, 0);
    assert.equal(writes, before, 'the lost response must never replay a mutation after restart');
    if (peerOp === 'delete') assert.deepEqual(recovered.notes, []);
    else assert.equal(recovered.notes[0].title, 'Peer version');
  }
  owner = 'migration-pending';
  const note = model.makeJournalNote('Local until migration is ready');
  await store.saveJournalNote(owner, note);
  rpcAvailable = false;
  const before = writes;
  const local = await store.syncJournal(owner);
  assert.equal(local.syncFailed, true);
  assert.equal(local.pending, 1);
  assert.equal(writes, before);
  assert.equal(local.notes[0].title, note.title);
  rpcAvailable = true;
  assert.equal((await restartJournal().syncJournal(owner)).pending, 0);
}

async function restoreForks() {
  for (const scenario of ['different-id', 'same-id', 'older', 'peer-deleted', 'delete-intent']) {
    owner = 'fork-' + scenario;
    const key = model.journalStorageKey(owner);
    const seed = model.makeJournalNote('Baseline', 'Before fork');
    await store.commitJournalNote(owner, seed);
    const snapshot = values.get(key);
    // Device A and restored device B start from exactly the same persisted bytes.
    const peerNote = {...seed, body:'Edited on A'};
    await store.commitJournalNote(owner, peerNote);
    if (scenario === 'older' || scenario === 'peer-deleted') {
      await store.deleteJournalNote(owner, seed.id);
      await store.syncJournal(owner);
    }
    values.set(key, snapshot);
    const restored = restartJournal();
    const id = scenario === 'different-id' ? 'different-note' : seed.id;
    const local = {...seed, id, body:'Only on restored B'};
    if (scenario === 'delete-intent') await restored.deleteJournalNote(owner, id);
    else await restored.saveJournalNote(owner, local);
    const before = writes;
    const result = await restored.syncJournal(owner);
    const review = result.reviews[0];
    assert.equal(result.reviews.length, 1);
    assert.equal(review.id, id);
    assert.equal(writes, before);
    assert.ok(!result.notes.some(note => note.body === local.body), 'unconfirmed edit is separate from account notes');
    const cold = restartJournal();
    assert.deepEqual((await cold.syncJournal(owner)).reviews, result.reviews);
    assert.equal(writes, before);
    if (scenario === 'delete-intent') {
      assert.equal(remote.get(owner + '/' + id).body, peerNote.body, 'unconfirmed delete cannot erase peer edit');
      await cold.resolveJournalReview(owner, review.key, 'dismiss');
      assert.equal((await cold.syncJournal(owner)).reviews.length,0);
      assert.equal(remote.get(owner + '/' + id).body, peerNote.body);
    } else {
      assert.equal(review.note.body, local.body);
      if (scenario === 'peer-deleted' || scenario === 'older') assert.ok(!remote.has(owner + '/' + id));
      // Recovery by explicit choice uses a fresh ID; even a double tap cannot duplicate it.
      await cold.resolveJournalReview(owner, review.key, 'copy');
      await cold.resolveJournalReview(owner, review.key, 'copy');
      const copied = await cold.syncJournal(owner);
      assert.equal(copied.reviews.length,0);
      const matches = copied.notes.filter(note => note.body === local.body);
      assert.equal(matches.length,1);
      assert.notEqual(matches[0].id,id);
      assert.equal(writes,before+1);
      if (scenario === 'same-id') assert.equal(remote.get(owner + '/' + id).body, peerNote.body);
      else assert.ok(!remote.has(owner + '/' + id));
    }
  }
}

async function upgradeCursorOnlyCheckpoint() {
  owner = 'old-cursor';
  const note = model.makeJournalNote('Older local copy', 'Only on device');
  const key = model.journalStorageKey(owner);
  for (const awaitingRead of [false,true]) {
    values.set(key, JSON.stringify({notes:[note],pending:[{op:'save',id:note.id,note,sequence:1,awaitingRead}],
      cursor:{client:'12345678-1234-4123-8123-123456789abc',sequence:1}}));
    const before = writes;
    const review = await restartJournal().syncJournal(owner);
    assert.equal(writes,before);
    assert.equal(review.pending,0);
    assert.equal(review.reviews[0].note.body,note.body);
    assert.deepEqual(review.notes,[]);
  }
}

async function switchAccountDuringRead() {
  const origin = 'switching';
  owner = origin;
  const note = model.makeJournalNote('Stays with its owner');
  await store.commitJournalNote(origin, note);
  interceptPage = () => {
    owner = 'b';
    return { data: [], error: null };
  };
  const interrupted = await store.syncJournal(origin);
  assert.equal(interrupted.syncFailed, true);
  assert.equal((await restartJournal().loadJournalLocal(origin)).notes[0].id, note.id);
  assert.ok(!(await store.loadJournalLocal('b')).notes.some(n => n.id === note.id));
  interceptPage = undefined;
}

async function mixedSaveAndDelete() {
  owner = 'mixed';
  const removed = model.makeJournalNote('Delete this note');
  const saved = model.makeJournalNote('Keep this note');
  await store.commitJournalNote(owner, removed);
  const staleRow = remote.get(owner + '/' + removed.id);
  await store.deleteJournalNote(owner, removed.id);
  await store.saveJournalNote(owner, saved);
  hideSelect = true;
  const hidden = await store.syncJournal(owner);
  assert.equal(hidden.pending, 2, 'a known filtered page cannot confirm a deletion by absence');
  hideSelect = false;
  interceptPage = page => ({ data: [...page, staleRow], error: null });
  const partial = await restartJournal().syncJournal(owner);
  assert.equal(partial.pending, 1, 'the visible save is confirmed independently');
  assert.deepEqual(partial.notes.map(n => n.id), [saved.id]);
  interceptPage = undefined;
  assert.equal((await store.syncJournal(owner)).pending, 0);

  // Another device deletes a delivered save before this device first observes it.
  // Its absence cannot authorize uploading the local copy a second time.
  hideSelect = true;
  const edit = { ...saved, body: 'Local revision' };
  await store.commitJournalNote(owner, edit);
  hideSelect = false;
  remote.delete(owner + '/' + edit.id);
  const before = writes;
  // Without the authoritative owner check a missing list row is still ambiguous.
  rpcAvailable = false;
  const ambiguous = await restartJournal().syncJournal(owner);
  assert.equal(ambiguous.pending, 1);
  assert.equal(ambiguous.notes[0].body, edit.body);
  rpcAvailable = true;
  const corroborated = await store.syncJournal(owner);
  assert.equal(corroborated.pending, 0);
  assert.deepEqual(corroborated.notes, []);
  assert.equal(remote.has(owner + '/' + edit.id), false);
  assert.equal(writes, before);
  await store.deleteJournalNote(owner, edit.id);
  const deleted = await store.syncJournal(owner);
  assert.deepEqual(deleted.notes, []);
  assert.equal(deleted.pending, 0);
}

async function reconcileOmittedConfirmedNote() {
  owner = 'confirm-omissions';
  const confirmed = model.makeJournalNote('Already confirmed', 'Original text');
  const unobserved = model.makeJournalNote('Local copy', 'Keep until confirmed');
  const confirmedKey = owner + '/' + confirmed.id;
  const unobservedKey = owner + '/' + unobserved.id;
  const storageKey = model.journalStorageKey(owner);
  assert.equal((await store.commitJournalNote(owner, confirmed)).pending, 0);

  // A filtered list omits the applied upload while the server receipt still sees the row.
  interceptPage = page => {

    return { data: page.filter(row => row.id !== unobserved.id), error: null };
  };
  const first = await store.commitJournalNote(owner, unobserved);
  assert.equal(first.pending, 1);
  const before = writes;

  // B edits the unrelated, previously confirmed note. The listing omits it.
  remote.set(confirmedKey, { ...remote.get(confirmedKey), body: 'Edited on B' });
  interceptPage = () => ({ data: [], error: null });
  const diskBefore = values.get(storageKey);
  failPointRead = true;
  try {
    const failed = await restartJournal().syncJournal(owner);
    assert.equal(failed.syncFailed, true);
    assert.equal(failed.pending, 1);
    assert.equal(failed.notes.find(note => note.id === confirmed.id)?.body, confirmed.body);
    assert.equal(values.get(storageKey), diskBefore, 'an interrupted exact read must leave the durable state intact');
  } finally {
    failPointRead = false;
  }
  const edited = await restartJournal().syncJournal(owner);
  assert.equal(edited.notes.find(note => note.id === confirmed.id)?.body, 'Edited on B',
    'an exact read can recover a confirmed row omitted from the list');

  remote.delete(confirmedKey);
  const deleted = await restartJournal().syncJournal(owner);
  assert.deepEqual(deleted.notes.map(note => note.id), [unobserved.id],
    'a pending save must not conceal the deletion of an unrelated confirmed note on B');
  assert.equal(deleted.notes[0].body, unobserved.body);
  assert.equal(deleted.pending, 1);
  assert.equal(deleted.syncFailed, true);
  const persisted = await restartJournal().loadJournalLocal(owner);
  assert.deepEqual(persisted.notes, deleted.notes);
  assert.equal(persisted.pending, 1);
  assert.equal(writes, before, 'confirming omissions must not replay a remote mutation');
  assert.equal(remote.has(unobservedKey), true);
  assert.equal(remote.has(confirmedKey), false);
  interceptPage = undefined;
}

async function failFinalLocalWrite() {
  owner = 'disk-interruption';
  const note = model.makeJournalNote('Keep my edit');
  await store.saveJournalNote(owner, note);
  const setItem = storage.setItem;
  const key = model.journalStorageKey(owner);
  storage.setItem = async (k, value) => {
    if (k === key && JSON.parse(value).pending.length === 0) throw Error('Disk write failed');
    await setItem(k, value);
  };
  const before = writes;
  try {
    const failed = await store.syncJournal(owner);
    assert.equal(failed.syncFailed, true);
    assert.equal(failed.pending, 1);
    assert.deepEqual(failed.notes, [note]);
  } finally {
    storage.setItem = setItem;
  }
  const fresh = restartJournal();
  assert.equal((await fresh.loadJournalLocal(owner)).pending, 1);
  const confirmed = await fresh.syncJournal(owner);
  assert.equal(confirmed.pending, 0);
  assert.equal(confirmed.syncFailed, false);
  assert.deepEqual(confirmed.notes, [note]);
  assert.equal(writes - before, 1, 'a failed local confirmation write must not replay the upload');
}

(async()=>{
  const paper=load(path.join(root,'app/_lib/hiddenArchive.ts'));
  const {PAGES}=load(path.join(root,'app/_lib/archiveArtifacts.ts'));
  const conversation=load(path.join(root,'app/_lib/archiveConversation.ts'));
  const found=async (scope=null)=>model.recoveredNotes(await args.getArgDiscoveryState(scope),await args.getArchiveFlags(scope));
  const ids=async scope=>(await found(scope)).map(n=>n.id);

  // Previously earned discoveries survive the switch to individual pages.
  const legacy='legacy';
  await args.markArchiveFlag('glowDescriptionRead',legacy);
  assert.deepEqual(await ids(legacy),['glow']);
  assert.match((await found(legacy))[0].body,/Some halos endure/);
  await args.markArchiveFlag('pencilTraceRead',legacy);
  await args.markArchiveFlag('introduced',legacy);
  await args.markEntryNoteDiscovered(legacy);
  await args.markTelescopeClueUnlocked(legacy);
  assert.deepEqual(await ids(legacy),['glow','pencil','garden'],'unlock is not discovery');
  await args.markSeventeenthStarDiscovered(legacy);
  assert.equal((await ids(legacy)).at(-1),'chart');
  await args.markNvDiscovered(legacy);
  await args.markWhiteRabbitClueUnlocked(legacy);
  await args.markWhiteRabbitDiscovered(legacy);
  await args.markFocusPracticeUnlocked(legacy);
  await args.markFocusPracticeNoteDiscovered(legacy);
  await args.markLibraryNotebookUnlocked(legacy);
  await args.markLibraryNotebookDiscovered(legacy);
  await args.markLanternCopyDiscovered(legacy);
  await args.markLanternFolderDiscovered(legacy);
  await args.markArchiveFlag('copyUnlocked',legacy);
  assert.equal((await ids(legacy)).at(-1),'opening');
  assert.ok(!(await ids(legacy)).includes('draft'));
  await args.markArchiveFlag('copyRead',legacy);
  assert.deepEqual((await ids(legacy)).slice(-2),['contact','relay']);
  await args.markArchiveFlag('draftRestored',legacy);
  assert.equal((await ids(legacy)).at(-1),'draft');
  await args.markArgAct1Complete(legacy);
  assert.ok(!(await ids(legacy)).includes('session'));
  await args.markArchiveFlag('completed',legacy);
  assert.equal((await ids(legacy)).at(-1),'session');

  // The Journal reads the persisted papers directly. Study notes stay separate.
  assert.deepEqual(await found(),[]);
  assert.equal(await args.canImportGuestDiscoveries('b'),false);
  assert.equal(await paper.findPage('tag',null),false);
  const changes=[];
  const unsubscribe=paper.onPaperChanged(scope=>changes.push(scope));
  const write=storage.setItem;
  storage.setItem=async()=>{ throw Error('Disk unavailable'); };
  try {
    await assert.rejects(paper.findPage('garden',null),/Disk unavailable/);
    assert.deepEqual(await found(),[]);
    assert.deepEqual(changes,[],'a failed write cannot announce a discovery');
  } finally {
    storage.setItem=write;
  }
  const open=async id=>{
    // Move forward past each fictional review date, without changing the system clock.
    reviewOffset += ({card:1, contact:2, log:4}[id] ?? 0) * 86400000;
    assert.equal(await paper.findPage(id,null),true,id);
    const copies=(await found()).filter(n=>n.id===id);
    assert.deepEqual(copies,[{id,...PAGES[id]}],id+' is saved automatically and exactly once');
  };
  await open('garden');
  await open('garden');
  assert.equal(await paper.findPage('tag',null),false,'a single page cannot unlock the chart');
  assert.deepEqual(changes,[null],'rereading and locked finds do not post duplicate discoveries');
  unsubscribe();
  for (const id of ['lantern','tag','chart','signature','rabbit','card','bookmark','recent','margin','notebook','glow','orb']) await open(id);
  assert.equal(await paper.findPage('opening',null),false,'one light is still missing');
  await open('star');
  assert.equal((await conversation.resolveArchiveReply('She was here first',null))?.text,PAGES.opening.body);
  assert.ok((await ids()).includes('opening'),'Ask replies are saved too');
  await open('relay');
  assert.equal(await paper.findPage('draft',null),false,'the frame is still missing');
  await open('contact');
  assert.equal((await conversation.resolveArchiveReply('Unerased first draft',null))?.text,PAGES.draft.body);
  for (const id of ['return','log']) await open(id);
  assert.equal(await paper.findPage('session',null),false,'the promise precedes the ending');
  await open('promise');
  await open('session');
  const guestClues=await found();
  assert.deepEqual(await found(),guestClues);
  assert.equal(new Set(guestClues.map(n=>n.id)).size,guestClues.length);
  assert.deepEqual((await store.loadJournalLocal(null)).notes,[]);
  assert.deepEqual(await found('a'),[]);
  assert.deepEqual(await found('b'),[]);

  // A fresh account cannot use anyone else's pages to satisfy prerequisites.
  assert.equal(await paper.findPage('chart','a'),false);
  assert.equal(await conversation.resolveArchiveReply('Who signed the chart?','a'),null);
  for (const id of ['garden','lantern','tag','chart']) assert.equal(await paper.findPage(id,'a'),true);
  assert.equal((await conversation.resolveArchiveReply('Who signed the chart?','a'))?.text,PAGES.imprint.body);
  assert.ok((await ids('a')).includes('imprint'));
  assert.equal(await conversation.resolveArchiveReply('Who signed the chart?','b'),null);
  assert.equal(await args.markNvDiscovered('b'),false);
  values.set(args.ARG_ENTRY_NOTE_DISCOVERED_KEY,'1');
  assert.equal((await args.getArgDiscoveryState('b')).entryNoteDiscovered,false);
  assert.deepEqual(await found('b'),[],'unowned legacy data stays private');
  await args.clearArgOwner('a');
  assert.deepEqual(await found('a'),[]);
  assert.deepEqual(await found(),guestClues);

  // Explicit local import: no transfer to another account, no duplicate credit or note upload.
  assert.equal(await args.canImportGuestDiscoveries('b'),true);
  const rewards=load(path.join(root,'app/_lib/archiveReward.ts'));
  assert.deepEqual(await rewards.completeArchive('https://example.invalid','fixture-token'),{status:'closed'});
  const callsBeforeImport=calls;
  assert.equal(await args.importGuestDiscoveries('b'),true);
  assert.deepEqual(await found('b'),guestClues);
  assert.equal(await args.importGuestDiscoveries('b'),false);
  assert.equal(await args.importGuestDiscoveries('a'),false);
  assert.equal(calls,callsBeforeImport,'import cannot call database reward RPC or upload notes');
  assert.deepEqual(await found('a'),[]);
  assert.deepEqual(await found(),guestClues,'guest record remains intact');

  const note={...model.makeJournalNote('Biology','<script>bad</script>','science'),id:'same-id'};
  const guest={...note,title:'Guest'};
  await store.saveJournalNote(null,guest);
  assert.equal((await store.loadJournalLocal(null)).notes[0].title,'Guest');
  assert.equal(calls,0,'guest content never sent to database');
  await store.saveJournalNote('a',note);
  offline=true;
  assert.equal((await store.syncJournal('a')).syncFailed,true);
  assert.equal((await store.loadJournalLocal('a')).pending,1);
  assert.equal((await store.loadJournalLocal('b')).notes.length,0);
  await store.writeJournalDraft('a',note);
  assert.equal(await store.readJournalDraft('b'),null);
  offline=false;
  assert.equal((await store.syncJournal('a')).pending,0);
  hideSelect=true;
  const copied=model.buildJournalCopy('discovery','film-cut','Copied lesson','Keep this explanation','Discover');
  const hidden=await store.saveJournalCopy('a', copied);
  assert.equal(hidden.duplicate,false);
  assert.equal(hidden.syncFailed,true);
  assert.equal(hidden.notes.some(n=>n.id==='discovery-film-cut'&&n.title==='Copied lesson'),true);
  assert.equal(hidden.notes.some(n=>n.title==='Biology'),true,'a hidden read cannot drop notes already on the device');
  const hiddenStored=await store.loadJournalLocal('a');
  assert.equal(hiddenStored.notes.some(n=>n.id==='discovery-film-cut'),true);
  assert.equal(hiddenStored.pending>=1,true);
  hideSelect=false;
  const shown=await store.syncJournal('a');
  assert.equal(shown.syncFailed,false);
  assert.equal(shown.pending,0);
  assert.equal(shown.notes.some(n=>n.id==='discovery-film-cut'),true);
  assert.equal(shown.notes.some(n=>n.title==='Biology'),true);
  await store.saveJournalNote('a',{...copied,title:'Edited lesson',body:'Learner notes'});
  await store.syncJournal('a');
  const again=await store.saveJournalCopy('a', copied);
  assert.equal(again.duplicate,true);
  assert.equal((await store.loadJournalLocal('a')).notes.find(n=>n.id==='discovery-film-cut').title,'Edited lesson');
  owner='b';
  await store.saveJournalNote('b',{...note,title:'B'});
  assert.equal((await store.syncJournal('b')).notes[0].title,'B');
  assert.equal((await store.syncJournal('a')).syncFailed,true,'wrong authenticated user cannot sync');
  owner='a';
  assert.equal((await store.syncJournal('a')).notes.some(n=>n.title==='Biology'),true);
  await store.deleteJournalNote('a',note.id);
  const remaining=await store.syncJournal('a');
  assert.equal(remaining.notes.some(n=>n.id===note.id),false);
  assert.equal(remaining.notes.some(n=>n.title==='Edited lesson'),true);
  assert.equal(remote.get('b/same-id').title,'B');
  await store.clearJournalOwner('a');
  assert.equal(await store.readJournalDraft('a'),null);
  assert.equal((await store.loadJournalLocal(null)).notes[0].title,'Guest');
  const callsBeforeGuestCopy=calls;
  const guestCopy=model.buildJournalCopy('discovery','art-color','Colors','Contrast','Discover');
  const guestSaved=await store.saveJournalCopy(null, guestCopy);
  assert.equal(guestSaved.duplicate,false);
  assert.equal(guestSaved.syncFailed,false);
  assert.equal((await store.loadJournalLocal(null)).notes.some(n=>n.id==='discovery-art-color'&&n.body==='Contrast'),true);
  assert.equal(await store.saveJournalCopy(null,{...guestCopy,body:'overwrite'}).then(r=>r.duplicate),true);
  assert.equal((await store.loadJournalLocal(null)).notes.find(n=>n.id==='discovery-art-color').body,'Contrast');
  assert.equal(calls,callsBeforeGuestCopy,'guest copy is not uploaded');
  assert.equal(model.matchingNotes([note],'SCIENCE').length,1);
  assert.doesNotMatch(model.noteHtml(note),/<script>/);
  assert.match(model.noteHtml(note),/&lt;script&gt;/);
  const restartGuard = setTimeout(() => { throw Error('restart scenario did not settle'); }, 5_000);
  try { await restartDuringRead(); } finally { clearTimeout(restartGuard); }
  await interruptSecondPage();
  await deleteBetweenPages();
  await interruptedBatch();
  await deleteDuringRecovery();
  await restartAfterServerCommit();
  await restoreForks();
  await upgradeCursorOnlyCheckpoint();
  await switchAccountDuringRead();
  await mixedSaveAndDelete();
  await reconcileOmittedConfirmedNote();
  await failFinalLocalWrite();
  console.log('PASS: progressive clue visibility, scoped drafts and notes, offline retries, interrupted reads and restarts, cross-device reconciliation, deletion, and HTML escaping.');
})().catch(e=>{console.error(e);process.exitCode=1;});
