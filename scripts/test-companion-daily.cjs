'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { create, act } = require('react-test-renderer');

const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');
const id = 'companion:balloons';

function load(file, imports) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } });
  const exports = {};
  vm.runInNewContext(outputText, { exports, console, require(name) {
    assert.ok(Object.hasOwn(imports, name), 'unexpected import ' + name);
    return imports[name];
  } }, { filename: file });
  return exports;
}

async function main() {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let owner = null, userReady = false, pausedRead;
  const data = new Map();
  const reads = [];
  const writes = [];
  function holdNextRead(key) {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    pausedRead = { key, promise };
    return { resolve, reject };
  }
  const storage = {
    async getItem(key) {
      reads.push(key);
      const value = data.get(key) ?? null;
      if (pausedRead?.key === key) {
        const hold = pausedRead;
        pausedRead = undefined;
        await hold.promise;
      }
      return value;
    },
    async setItem(key, value) { writes.push(key); data.set(key, value); },
    async removeItem(key) { writes.push(key); data.delete(key); },
  };
  const canonical = load('app/_lib/canonId.ts', {});
  const friendship = load('app/_lib/commonCompanionFriendship.ts', { './canonId': canonical });
  const { CompanionProvider, useCompanion } = load('app/context/CompanionContext.tsx', {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@react-native-async-storage/async-storage': { default: storage },
    './UserContext': { useUser: () => ({ supabaseUserId: owner, ready: userReady }) },
    './PurchasesContext': { usePurchases: () => ({ purchases: {} }) },
    '../_lib/canonId': canonical, '../_lib/commonCompanionFriendship': friendship,
    '../_lib/companionsCatalog': { COMPANIONS: [{ id, canonId: id, role: 'cosmetic' }] },
  });
  let api, tree;
  const renders = [];
  function Capture() {
    api = useCompanion();
    renders.push({ owner, active: api.activeCompanionId, points: api.getFriendshipPoints(id) });
    return null;
  }
  const app = () => React.createElement(CompanionProvider, {}, React.createElement(Capture));
  const switchTo = async nextOwner => {
    owner = nextOwner;
    await act(async () => { tree.update(app()); });
  };
  const status = () => api.getFriendshipDailyStatus(id);
  const available = () => {
    const s = status();
    return [s.tapsRemaining, s.petsRemaining, s.activitiesRemaining];
  };
  await act(async () => { tree = create(app()); });
  assert.equal(reads.length, 0, 'cold auth must resolve before reading guest data');
  assert.equal(api.ready, false);
  userReady = true;
  await switchTo('fixture');
  assert.ok(api.ready);
  assert.deepEqual(available(), [8, 2, 5]);
  await act(async () => {
    for (let tap = 0; tap < 3; tap++) await api.recordCompanionInteraction(id, 'tap');
    for (let pet = 0; pet < 2; pet++) await api.recordCompanionInteraction(id, 'pet');
  });
  assert.deepEqual(available(), [1, 0, 1], 'only one additional action can earn the last daily point');
  await act(async () => {
    const result = await api.recordCompanionActivity(id, 'quiz');
    assert.equal(result.awardedPoints, 1);
    assert.equal(result.dailyCapReached, true);
  });
  await act(async () => { await api.reload(); });
  assert.deepEqual(available(), [0, 0, 0]);
  assert.equal(status().friendshipPointsEarned, 10);
  assert.equal(status().friendshipPointsRemaining, 0);
  assert.equal(status().friendshipPointCap, 10);

  const dailyKey = '@nova/companion.friendship.daily.v1/fixture';
  const previousDay = JSON.parse(data.get(dailyKey));
  previousDay.date = '2000-01-01';
  data.set(dailyKey, JSON.stringify(previousDay));
  await act(async () => { await api.reload(); });
  assert.deepEqual(available(), [8, 2, 5]);
  assert.equal(status().friendshipPointsRemaining, 10);
  assert.equal(status().friendshipPointsEarned, 0);
  assert.equal(api.getFriendshipPoints(id), 10);
  await act(async () => { await api.equipCompanion(id); });
  const fixtureApi = api;
  const aKey = '@nova/companion.active/fixture';
  const bKey = '@nova/companion.active/other';
  data.set(bKey, 'companion:hearts');
  const delayedA = holdNextRead(aKey);
  let oldRead;
  await act(async () => { oldRead = api.reload(); });
  await switchTo('other');
  assert.equal(api.activeCompanionId, 'companion:hearts');
  assert.ok(renders.filter(r => r.owner === 'other').every(r => r.active !== id && r.points === 0),
    'no render may display the previous learner’s active companion or points');
  await act(async () => { delayedA.resolve(); await oldRead; });
  assert.equal(api.activeCompanionId, 'companion:hearts', 'a late read from A cannot hydrate B');
  assert.equal(api.getFriendshipPoints(id), 0);

  const slowB = holdNextRead(bKey);
  let oldB;
  await act(async () => { oldB = api.reload(); });
  data.set(bKey, id);
  await act(async () => { await api.reload(); });
  await act(async () => { slowB.resolve(); await oldB; });
  assert.equal(api.activeCompanionId, id, 'a late reload cannot undo a newer read of the same account');

  const failedB = holdNextRead(bKey);
  await act(async () => { oldB = api.reload(); });
  await switchTo(null);
  await act(async () => { failedB.reject(new Error('synthetic old read')); await oldB; });
  assert.ok(api.ready);
  assert.equal(api.activeCompanionId, null);
  assert.equal(api.getFriendshipPoints(id), 0);
  await switchTo('fixture');
  assert.equal(api.activeCompanionId, id);
  assert.equal(api.getFriendshipPoints(id), 10);
  const beforeReads = reads.length, beforeWrites = writes.length;
  await act(async () => {
    await fixtureApi.reload();
    await fixtureApi.clearCompanion();
    await fixtureApi.equipCompanion('companion:hearts');
    assert.equal((await fixtureApi.recordCompanionInteraction(id, 'tap')).awardedPoints, 0);
  });
  assert.equal(reads.length, beforeReads, 'an old login cannot issue reads after reentry');
  assert.equal(writes.length, beforeWrites, 'an old login cannot write after reentry');
  assert.equal(api.activeCompanionId, id);
  assert.equal(api.getFriendshipPoints(id), 10);
  const slowLogin = holdNextRead(aKey);
  let waitingAward;
  await act(async () => {
    oldRead = api.reload();
    waitingAward = api.recordCompanionInteraction(id, 'tap');
    slowLogin.resolve();
    await oldRead;
    assert.equal((await waitingAward).awardedPoints, 1, 'a current-owner action survives pending hydration');
  });
  assert.equal(api.getFriendshipPoints(id), 11);
  await act(async () => { tree.unmount(); });
  console.log('Companion daily awards, account switches, delayed reads, guest isolation, and same-account reentry passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
