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
  const data = new Map();
  const storage = {
    async getItem(key) { return data.get(key) ?? null; },
    async setItem(key, value) { data.set(key, value); },
  };
  const canonical = load('app/_lib/canonId.ts', {});
  const friendship = load('app/_lib/commonCompanionFriendship.ts', { './canonId': canonical });
  const { CompanionProvider, useCompanion } = load('app/context/CompanionContext.tsx', {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@react-native-async-storage/async-storage': { default: storage },
    './UserContext': { useUser: () => ({ supabaseUserId: 'fixture' }) },
    './PurchasesContext': { usePurchases: () => ({ purchases: {} }) },
    '../_lib/canonId': canonical, '../_lib/commonCompanionFriendship': friendship,
    '../_lib/companionsCatalog': { COMPANIONS: [{ id, canonId: id, role: 'cosmetic' }] },
  });
  let api, tree;
  function Capture() { api = useCompanion(); return null; }
  const status = () => api.getFriendshipDailyStatus(id);
  const available = () => {
    const s = status();
    return [s.tapsRemaining, s.petsRemaining, s.activitiesRemaining];
  };
  await act(async () => { tree = create(React.createElement(CompanionProvider, {}, React.createElement(Capture))); });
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
  await act(async () => { tree.unmount(); });
  console.log('Companion award, daily status, reload, and next local day passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
