'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');

const disk = new Map();
let failHistory = false;
const storage = {
  getAllKeys: async () => [...disk.keys()],
  getItem: async key => disk.get(key) ?? null,
  setItem: async (key, value) => { disk.set(key, value); },
  removeItem: async key => {
    if (failHistory && key === '@nova/quizHistory.v1:A') throw Error('device unavailable');
    disk.delete(key);
  },
  multiRemove: async keys => { for (const key of keys) disk.delete(key); },
};
const original = Module._load;
Module._load = function (name, parent, main) {
  // Node provides Web Crypto; loading the native shim here would require Metro.
  if (name === 'react-native-get-random-values') return {};
  if (name === '@react-native-async-storage/async-storage') return { default: storage };
  if (name.endsWith('/lib/supabase')) return { supabase: {} };
  return original.call(this, name, parent, main);
};
require.extensions['.ts'] = function (mod, filename) {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  mod._compile(outputText, filename);
};
const {cleanDeletedAccount, resumeDeletedAccountCleanup} = require('../features/account/deletedAccountData.ts');
function exampleKeys(id) {
  return [
    '@nova/journal/v1/user/' + id, '@nova/journal/v1/user/' + id + '/draft',
    '@nova/discover/interests.v1/account/' + id, '@nova/discover/journey.v1/account/' + id,
    '@nova/collections/v2/account/' + id, '@nova/island-garden/v1/account/' + id,
    '@nova/spaced-review:v1:' + id + ':science', '@nova/study-expedition:completed:v1:' + id + ':2026-12-01',
    '@achieve/unlocked.v1.user.' + id, '@nova/streak.meta.user.' + id + '.v1',
    '@nova/quizHistory.v1:' + id, '@nova/focusPractice.v1:' + id,
    '@nova/purchases/' + id, '@nova/themeId.user.' + id, '@nova/cursor.equipped.v1.user.' + id,
    '@nova/merchStartUntil.v1:' + id, '@nova/ask/pending-clear/' + id, '@nova/ask/pending-withdrawal/' + id,
    '@nova/verified-quiz/v1/' + encodeURIComponent(id),
    '@nova/verified-quiz-complete/v1/' + id + '/attempt-fixture',
    '@nova/companion.active/' + id, '@nova/active-companion/' + id,
    '@nova/companion.friendship.v1/' + id, '@nova/companion.friendship.daily.v1/' + id,
    '@nova/companion.pinnedCard.v1/' + id,
    '@nova/companion.dailyCheckIn.v1/' + id + '/2026-12-09',
    '@nova/companion.bondAction.v1/' + id + '/2026-12-09/similar_question',
    '@nova/coins:user:' + id, '@nova/coins:user:' + id + ':meta:v2',
    '@nova/content-cache/v1/' + encodeURIComponent(id) + '/ask-transcript',
    '@nova/dailyQuests.v1:' + id + ':2026-12-08:lineup',
  ];
}
async function eraseWhileJourneySaveIsPending() {
  const {updateStoredJourney} = require('../features/discover/journeyStorage.ts');
  const key = '@nova/discover/journey.v1/account/erasure-fixture';
  const underlyingSet = storage.setItem;
  let confirmAttempt, finishWrite;
  const attempted = new Promise(resolve => { confirmAttempt = resolve; });
  const release = new Promise(resolve => { finishWrite = resolve; });
  storage.setItem = async (name, value) => {
    if (name === key) {
      confirmAttempt();
      await release;
    }
    return underlyingSet(name, value);
  };
  try {
    const save = updateStoredJourney(key, old => ({...old, completed: ['silent-film']}));
    await attempted;
    const erase = cleanDeletedAccount('erasure-fixture');
    // Let cleanup enumerate a store in which the pending first save is absent.
    await new Promise(resolve => setImmediate(resolve));
    finishWrite();
    await Promise.all([save, erase]);
    assert.equal(disk.has(key), false, 'a pending first Adventure save must not resurrect an erased owner');
  } finally {
    finishWrite();
    storage.setItem = underlyingSet;
  }
}
(async () => {
  const { discoveryStorageKey } = require('../app/_lib/discoveryModel.ts');
  const { discoveryStorageKey: startupDiscoveryKey } = require('../app/_lib/discoveryStorageKey.ts');
  const { journeyKey } = require('../app/_lib/journeyModel.ts');
  const { journeyKey: startupJourneyKey } = require('../app/_lib/journeyKey.ts');
  const { profileKey } = require('../features/adaptiveIsland/preferences.ts');
  const { profileKey: startupProfileKey } = require('../features/adaptiveIsland/profileKey.ts');
  const { studioKey } = require('../features/nightStudio/progress.ts');
  const { studioKey: startupStudioKey } = require('../features/nightStudio/studioKey.ts');
  for (const owner of [null, 'guest', 'A', 'a/b']) {
    assert.equal(startupDiscoveryKey(owner), discoveryStorageKey(owner));
    assert.equal(startupJourneyKey(owner), journeyKey(owner));
    assert.equal(startupProfileKey(owner), profileKey(owner));
    assert.equal(startupStudioKey(owner), studioKey(owner));
  }
  await eraseWhileJourneySaveIsPending();
  const erased = exampleKeys('A');
  const retained = [...exampleKeys('AB'), '@nova/journal/v1/guest', '@nova/coins:guest:v4',
    '@nova/discover/journey.v1/guest', '@nova/spaced-review:v1:guest:science', '@nova/companion.active/guest',
    '@nova/purchases/guest', '@nova/themeId.guest', '@nova/cursor.equipped.v1.guest',
    '@nova/quizHistory.v1', 'app.ui.preferences',
    '@nova/content-cache/v1/guest/ask-transcript', '@nova/dailyQuests.v1/guest'];
  for (const key of [...erased, ...retained]) disk.set(key, 'fixture');
  disk.set('nova.supabase.auth.v3', JSON.stringify({user: {id: 'A'}, access_token: 'synthetic-token'}));
  disk.set('auth.supabase.jwt', 'synthetic-token');
  disk.set('user.profile.v1', JSON.stringify({id: 'AB'}));
  retained.push('user.profile.v1');
  failHistory = true;
  await assert.rejects(cleanDeletedAccount('A'), /device unavailable/);
  assert.equal(disk.get('@nova/deleted-account/v1/A'), '1', 'retain cleanup receipt across failure');
  failHistory = false;
  await resumeDeletedAccountCleanup();
  for (const key of erased) assert.equal(disk.has(key), false, key);
  assert.deepEqual([...disk.keys()].sort(), retained.sort(), 'preserve similar account IDs, guest and unowned data');
  await resumeDeletedAccountCleanup();
  await assert.rejects(cleanDeletedAccount('guest'), /Missing deleted account/);
  console.log('PASS: confirmed local erasure, retry after device failure, guest and other-owner isolation');
})().catch(e => { console.error(e); process.exitCode = 1; });
