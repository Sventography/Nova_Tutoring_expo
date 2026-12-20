// Exercise the real UserProvider with local storage and controllable provider responses.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadProfileHelper(root, relativePath) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS,
  }}).outputText;
  const exported = {};
  vm.runInNewContext(code, {
    exports: exported, URL, URLSearchParams, decodeURIComponent, encodeURIComponent, process: {env: {}},
    require(name) {
      assert.equal(name, '../../shared/username_filter_words.json');
      return {default: require(path.join(root, 'shared/username_filter_words.json'))};
    },
  });
  return exported;
}

function pending() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}

async function main() {
  const storage = new Map([['user.profile.v1', JSON.stringify({id: 'A', username: 'Cached A'})]]);
  const reads = [], updates = [], effects = [], hooks = [];
  const seeds = [], refreshes = [];
  let foreground, deleteResponse, storageEvent;
  const cleanupKey = owner => '@nova/deleted-account/v1/' + owner;
  const cleanedOwners = [];
  const initial = pending();
  let loginData, listener, value, cursor, dirty;
  const react = {
    createContext: () => ({Provider: 'Provider'}),
    useRef(value) { const i = cursor++; return hooks[i] ||= {current: value}; },
    useState(initial) {
      const i = cursor++;
      hooks[i] ||= {value: initial};
      return [hooks[i].value, next => { hooks[i].value = next; dirty = true; }];
    },
    useEffect(action, deps) {
      const i = cursor++;
      if (!hooks[i] || !deps.every((v, j) => Object.is(v, hooks[i][j]))) effects.push(action);
      hooks[i] = deps;
    },
  };
  const disk = {
    async getItem(k) { return storage.get(k) ?? null; },
    async setItem(k, v) { storage.set(k, v); },
    async removeItem(k) { storage.delete(k); },
    async getAllKeys() { return [...storage.keys()]; },
    async multiRemove(keys) { keys.forEach(k => storage.delete(k)); },
  };
  const auth = {
    getSession: () => initial.promise,
    onAuthStateChange(fn) { listener = fn; return {data: {subscription: {unsubscribe() {}}}}; },
    async refreshSession() {
      const req = pending(); refreshes.push(req);
      const result = await req.promise;
      if (result.data?.session) listener('TOKEN_REFRESHED', result.data.session);
      return result;
    },
    async signUp() { assert.fail('Paused registration must not call Auth'); },
    async signInWithPassword() { return {data: loginData}; },
    async signOut() { listener('SIGNED_OUT', null); return {}; },
  };
  const db = {
    auth, async rpc() { assert.fail('Paused registration must not check usernames'); },
    from() {
      let id, updating = false;
      return {
        async insert(row) { seeds.push(row); return {error: null}; },
        async upsert(row, opts) { assert.equal(opts.ignoreDuplicates, true); seeds.push(row); return {}; },
        select() { return this; }, eq(_field, owner) { id = owner; return this; },
        update() { updating = true; return this; },
        maybeSingle() {
          const req = pending();
          (updating ? updates : reads).push({id, ...req});
          return req.promise;
        },
      };
    },
  };
  const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'app/context/UserContext.tsx'), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS,
  }}).outputText;
  const exported = {};
  const locks = {};
  const lockSource = fs.readFileSync(path.join(root, 'features/storage/withStorageLock.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(lockSource, {compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS,
  }}).outputText, {exports: locks});
  vm.runInNewContext(code, {
    exports: exported, process: {env: {}},
    window: {
      addEventListener(event, fn) { if (event === 'storage') storageEvent = fn; },
      removeEventListener() {},
    },
    fetch: async (url, options) => {
      assert.match(url, /\/api\/account\/delete$/);
      assert.equal(options.headers.Authorization, 'Bearer test-A');
      return deleteResponse;
    }, console: {log() {}, warn() {}},
    URL, URLSearchParams, decodeURIComponent, encodeURIComponent,
    setTimeout(fn, delay) { if (!delay) queueMicrotask(fn); return 1; }, clearTimeout() {},
    require(name) {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return {jsx: (_type, props) => props};
      if (name === 'react-native') return {AppState: {addEventListener: (_event, fn) => { foreground = fn; return {remove() {}}; }}, Platform: {OS: 'web'}};
      if (name === '@react-native-async-storage/async-storage') return {default: disk};
      if (name === '../../features/account/deletedAccountData') return {
        deletedAccountCleanupKey: cleanupKey,
        resumeDeletedAccountCleanup: async () => {},
        cleanDeletedAccount: async id => { cleanedOwners.push(id); },
      };
      if (name === '../../features/privacy/eligibility') return {REGISTRATION_PAUSED: 'New account registration is paused.'};
      if (name === '../../features/storage/withStorageLock') return locks;
      if (name === '../_lib/guestWallet') return {GUEST_META_KEY: '@nova/coins:guest:v4:meta:v2'};
      if (name === '../lib/supabase') return {supabase: db};
      if (name === '../_lib/profileIdentity') return loadProfileHelper(root, 'app/_lib/profileIdentity.ts');
      if (name === '../_lib/usernameFilter') return loadProfileHelper(root, 'app/_lib/usernameFilter.ts');
      if (['expo-constants', '../_lib/passwordRecovery', '../_lib/journalStorage', '../utils/argState'].includes(name)) return {};
      throw new Error('Unexpected import ' + name);
    },
  });
  function render() {
    dirty = false; cursor = 0; value = exported.UserProvider({children: null}).value;
    while (effects.length) effects.shift()();
  }
  async function settle() {
    for (let i = 0; i < 35; i++) { await Promise.resolve(); if (dirty) render(); }
  }
  const session = id => ({user: {id, email: id + '@example.test'}, access_token: 'test-' + id});
  const signIn = id => listener('SIGNED_IN', session(id));
  const finish = (req, name) => req.resolve({data: {
    id: req.id, username: name, contact_email: req.id + '@example.test',
  }});
  render();
  await settle();
  assert.equal(value.user, null, 'The cached user waits for a matching session');
  signIn('B'); await settle();
  initial.resolve({data: {session: session('A')}}); await settle();
  assert.equal(value.supabaseUserId, 'B', 'Fresh session wins over slow bootstrap');
  const firstB = reads.find(req => req.id === 'B');
  assert.ok(firstB);
  finish(firstB, 'FirstB'); await settle();
  assert.equal(value.user.id, 'B');
  signIn('A'); await settle();
  assert.equal(value.user, null, 'Previous profile disappears on owner change');
  const oldA = reads.at(-1);
  signIn('B'); await settle(); finish(reads.at(-1), 'LatestB'); await settle();
  finish(oldA, 'LateA'); await settle();
  assert.equal(value.user.id, 'B', 'Delayed profile does not replace the active owner');
  assert.equal(JSON.parse(storage.get('user.profile.v1')).id, 'B');
  const edit = value.updateProfile({askPersonality: 'calm_focus'});
  await settle();
  assert.equal(updates.length, 1);
  signIn('A'); await settle(); finish(reads.at(-1), 'NowA'); await settle();
  updates[0].resolve({error: new Error('Profile update unavailable')});
  await assert.rejects(edit); await settle();
  assert.equal(value.user.id, 'A', 'Failed B save cannot restore B in A');
  assert.equal(JSON.parse(storage.get('user.profile.v1')).id, 'A');
  signIn('B'); await settle();
  const firstVisit = reads.at(-1);
  signIn('A'); await settle(); signIn('B'); await settle();
  finish(reads.at(-1), 'NewB'); await settle();
  finish(firstVisit, 'OldB'); await settle();
  assert.equal(value.username, 'NewB', 'Returning to B discards B work from a previous session');
  signIn('A'); await settle();
  const pendingA = reads.at(-1);
  await value.signOut(); await settle();
  finish(pendingA, 'LateA'); await settle();
  assert.equal(value.user, null, 'Guest stays signed out after slow account read');
  assert.equal(storage.has('user.profile.v1'), false);
  assert.equal(storage.has('auth.supabase.jwt'), false);
  storage.set('user.profile.v1', JSON.stringify({id: 'A', username: 'Restored'}));
  listener('INITIAL_SESSION', session('A')); await settle();
  assert.equal(value.username, 'Restored', 'A confirmed session may load its own cached profile offline');
  reads.at(-1).resolve({error: new Error('Offline')}); await settle();
  assert.equal(value.username, 'Restored');
  signIn('A'); await settle();
  reads.at(-1).resolve({data: null}); await settle();
  assert.equal(seeds.length, 1);
  const afterSeed = reads.at(-1);
  afterSeed.resolve({data: {id: 'A', username: 'LongSavedUsername', avatar_url: 'https://example.test/synthetic.jpg', contact_email: 'A@example.test'}});
  await settle();
  assert.equal(value.username, 'LongSavedUsername', 'After create-only seed, read the actual existing account row');
  assert.equal(value.user.avatarUrl, 'https://example.test/synthetic.jpg');
  foreground('active'); foreground('active'); await settle();
  assert.equal(refreshes.length, 1, 'Coalesce repeated foreground notifications');
  const beforeRefresh = reads.length;
  refreshes[0].resolve({data: {session: session('A'), user: session('A').user}}); await settle();
  assert.equal(reads.length, beforeRefresh + 1, 'The SDK refresh notification hydrates exactly once');
  finish(reads.at(-1), 'LongSavedUsername'); await settle();
  assert.equal(value.user.avatarUrl, 'https://example.test/synthetic.jpg', 'A response without an avatar field does not erase a saved photo');
  assert.equal(JSON.parse(storage.get('user.profile.v1')).avatarUrl, 'https://example.test/synthetic.jpg');
  await value.signOut(); await settle();
  foreground('active'); await settle();
  assert.equal(refreshes.length, 1, 'Foregrounding as a guest never requests a session refresh');
  await assert.rejects(value.signUpWithEmailPassword('Tester', 'test@example.test', 'fixture'), /registration is paused/);
  loginData = {user: {id: 'A'}, session: null};
  await assert.rejects(value.loginWithEmailPassword('A@example.test', 'fixture'), /could not start your session/);
  signIn('A'); await settle(); finish(reads.at(-1), 'AccountA'); await settle();
  loginData = {user: session('A').user, session: session('A')};
  for (const body of ['<html>upstream unavailable</html>', '{"ok":true}', '{"ok":true,"deleted":false}']) {
    deleteResponse = {ok: true, text: async () => body};
    await assert.rejects(value.deleteAccount('fixture'), /could not confirm/);
    assert.equal(value.supabaseUserId, 'A');
    assert.deepEqual(cleanedOwners, [], 'ambiguous responses never erase device data');
  }
  const response = pending();
  deleteResponse = {ok: true, text: () => response.promise};
  const deletingA = value.deleteAccount('fixture');
  await settle(); signIn('B'); await settle(); finish(reads.at(-1), 'AccountB'); await settle();
  response.resolve('{"ok":true,"deleted":true}');
  assert.equal((await deletingA).cleanupPending, false);
  await settle();
  assert.equal(value.supabaseUserId, 'B', 'an older deletion response must not log B out');
  assert.equal(JSON.parse(storage.get('user.profile.v1')).id, 'B');
  assert.deepEqual(cleanedOwners, ['A']);
  storageEvent({key: cleanupKey('A'), newValue: '1'}); await settle();
  assert.equal(value.supabaseUserId, 'B', 'another owner’s erasure is ignored');
  storageEvent({key: cleanupKey('B'), newValue: '1'}); await settle();
  assert.equal(value.supabaseUserId, null, 'a confirmed erasure signs this owner out in other tabs');
  console.log('PASS: profile bootstrap, delayed cross-account hydration, sign-out, incomplete responses and closed public registration');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
