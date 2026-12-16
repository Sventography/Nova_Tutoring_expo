// Username and avatar persistence. Run with: node scripts/test-profile-identity.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');

function loadTs(relativePath) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions: {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
  }}).outputText;
  const exported = {};
  const module = {exports: exported};
  vm.runInNewContext(code, {
    exports: exported,
    module,
    process: {env: {}},
    URL,
    URLSearchParams,
    decodeURIComponent,
    encodeURIComponent,
    require(name) {
      if (name === '../../shared/username_filter_words.json') return {default: require(path.join(root, 'shared/username_filter_words.json'))};
      if (name === '../_lib/profileIdentity') return loadTs('app/_lib/profileIdentity.ts');
      throw new Error('Unexpected import ' + name);
    },
  });
  return exported;
}

function pending() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}

async function providerCases(identity) {
  const userId = '11111111-1111-4111-8111-111111111111';
  const storage = new Map();
  const writes = [];
  let profileRow = {
    id: userId,
    username: 'Student',
    contact_email: 'owner@example.test',
    avatar_url: `https://example.supabase.co/storage/v1/object/sign/avatars/${userId}/avatar-1.jpg?token=secret`,
    avatar_key: null,
  };
  const react = {
    createContext: () => ({Provider: 'Provider'}),
    useRef(value) { return {current: value}; },
    useState(initial) {
      const slot = {value: initial};
      return [slot.value, next => { slot.value = next; provider.value = exported.UserProvider({children: null}).value; }];
    },
    useEffect() {},
  };
  let exported = {};
  let provider;
  const disk = {
    async getItem(key) { return storage.get(key) ?? null; },
    async setItem(key, value) { storage.set(key, value); },
    async removeItem(key) { storage.delete(key); },
    async getAllKeys() { return [...storage.keys()]; },
    async multiRemove(keys) { keys.forEach(key => storage.delete(key)); },
  };
  const auth = {
    async getSession() { return {data: {session: null}}; },
    onAuthStateChange() { return {data: {subscription: {unsubscribe() {}}}}; },
    async updateUser() { return {data: {}, error: null}; },
    async signOut() { return {}; },
    async rpc() { return {data: 'ok'}; },
  };
  const db = {
    auth,
    async rpc() { return {data: 'ok'}; },
    from() {
      let updating = null;
      const builder = {
        select() { return builder; },
        insert(payload) { writes.push({op: 'insert', payload}); return builder; },
        update(payload) { updating = payload; writes.push({op: 'update', payload}); return builder; },
        eq() { return builder; },
        maybeSingle() {
          if (updating) return Promise.resolve({data: {id: userId}, error: null});
          return Promise.resolve({data: profileRow, error: null});
        },
        then(resolve, reject) { return Promise.resolve({error: null}).then(resolve, reject); },
      };
      return builder;
    },
    storage: {
      from() {
        return {
          createSignedUrl(key) {
            return Promise.resolve({data: {signedUrl: `https://example.supabase.co/storage/v1/object/sign/avatars/${key}?token=fresh`}});
          },
          getPublicUrl(key) {
            return {data: {publicUrl: `https://example.supabase.co/storage/v1/object/public/avatars/${key}`}};
          },
        };
      },
    },
  };

  const source = fs.readFileSync(path.join(root, 'app/context/UserContext.tsx'), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS,
  }}).outputText;
  const hooks = [];
  let cursor = 0;
  let dirty = false;
  const reactHooks = {
    createContext: () => ({Provider: 'Provider'}),
    useRef(value) {
      const index = cursor++;
      hooks[index] ||= {current: value};
      return hooks[index];
    },
    useState(initial) {
      const index = cursor++;
      hooks[index] ||= {value: initial};
      return [hooks[index].value, next => { hooks[index].value = next; dirty = true; }];
    },
    useEffect(action, deps) {
      const index = cursor++;
      if (!hooks[index] || !deps.every((value, j) => Object.is(value, hooks[index][j]))) effects.push(action);
      hooks[index] = deps;
    },
  };
  const effects = [];
  vm.runInNewContext(code, {
    exports: exported, process: {env: {}}, console: {log() {}, warn() {}},
    window: {addEventListener() {}, removeEventListener() {}},
    URL, URLSearchParams, decodeURIComponent, encodeURIComponent,
    setTimeout(fn, delay) { if (!delay) queueMicrotask(fn); return 1; }, clearTimeout() {},
    require(name) {
      if (name === 'react') return reactHooks;
      if (name === 'react/jsx-runtime') return {jsx: (_type, props) => props};
      if (name === 'react-native') return {AppState: {addEventListener: () => ({remove() {}})}, Platform: {OS: 'web'}};
      if (name === '@react-native-async-storage/async-storage') return {default: disk};
      if (name === '../_lib/usernameFilter') return loadTs('app/_lib/usernameFilter.ts');
      if (name === '../lib/supabase') return {supabase: db};
      if (name === '../_lib/profileIdentity') return identity;
      if (name === '../../features/storage/withStorageLock') return {
        withStorageLock: async (_key, action) => action(),
      };
      if (name === '../../features/privacy/eligibility') return {
        REGISTRATION_PAUSED: 'New account registration is paused.',
      };
      if (name === '../../features/account/deletedAccountData') return {
        deletedAccountCleanupKey: owner => '@nova/deleted-account/v1/' + owner,
        resumeDeletedAccountCleanup: async () => {},
        cleanDeletedAccount: async () => {},
      };
      if (name === '../_lib/guestWallet') return {GUEST_META_KEY: '@nova/coins:guest:v4:meta:v2'};
      if (['expo-constants', '../_lib/passwordRecovery', '../_lib/journalStorage', '../utils/argState'].includes(name)) return {};
      throw new Error('Unexpected import ' + name);
    },
  });

  function render() {
    dirty = false;
    cursor = 0;
    provider = exported.UserProvider({children: null}).value;
    while (effects.length) effects.shift()();
  }
  async function settle() {
    for (let i = 0; i < 40; i++) {
      await Promise.resolve();
      if (dirty) render();
    }
  }

  storage.set('user.profile.v1', JSON.stringify({
    id: userId,
    username: 'ChosenName',
    avatarUrl: `https://example.supabase.co/storage/v1/object/public/avatars/${userId}/avatar-1.jpg`,
    avatarKey: `${userId}/avatar-1.jpg`,
  }));
  const session = {
    user: {
      id: userId,
      email: 'owner@example.test',
      user_metadata: {username: 'ChosenName'},
    },
    access_token: 'token',
  };
  db.auth.signInWithPassword = async () => ({data: {user: session.user, session}, error: null});
  render();
  await settle();
  await provider.loginWithEmailPassword('owner@example.test', 'secret');
  await settle();

  assert.equal(provider.username, 'ChosenName', 'placeholder server username does not replace the saved name');
  assert.match(provider.avatar || '', /avatar-1\.jpg/, 'saved photo is still shown');
  const repair = writes.filter(write => write.op === 'update').map(write => write.payload);
  assert.ok(repair.some(payload => payload.username === 'ChosenName'), 'placeholder username is repaired from the saved name');
  assert.ok(repair.every(payload => payload.avatar_url !== null), 'repair never writes a null photo');
  assert.ok(!JSON.stringify(repair).includes('token=secret'), 'expiring signed URL is not what gets stored');
  assert.ok(repair.some(payload => payload.avatar_key === `${userId}/avatar-1.jpg`), 'photo storage key is saved');

  writes.length = 0;
  profileRow = {
    ...profileRow,
    username: 'ChosenName',
    avatar_url: `https://example.supabase.co/storage/v1/object/public/avatars/${userId}/avatar-1.jpg`,
    avatar_key: `${userId}/avatar-1.jpg`,
  };
  await provider.updateProfile({username: 'Student', avatarUri: null, avatar: 'file:///tmp/photo.jpg'});
  await settle();
  const clobber = writes.filter(write => write.op === 'update').map(write => write.payload);
  assert.equal(clobber.length, 1);
  assert.equal(clobber[0].username, undefined, 'empty or placeholder name is not written');
  assert.equal(clobber[0].avatar_url, undefined, 'file URI and null photo are not written');
  assert.equal(provider.username, 'ChosenName');

  await provider.updateProfile({
    avatar: `https://example.supabase.co/storage/v1/object/sign/avatars/${userId}/avatar-9.jpg?token=expires`,
  });
  await settle();
  const signedWrite = writes.filter(write => write.op === 'update').at(-1).payload;
  assert.equal(signedWrite.avatar_key, `${userId}/avatar-9.jpg`);
  assert.equal(signedWrite.avatar_url, `https://example.supabase.co/storage/v1/object/public/avatars/${userId}/avatar-9.jpg`);
  assert.equal(signedWrite.avatar_url.includes('token='), false);
}

async function main() {
  const identity = loadTs('app/_lib/profileIdentity.ts');
  const userId = '11111111-1111-4111-8111-111111111111';

  assert.equal(identity.preferSavedUsername('ChosenName', 'Student', 'Nova'), 'ChosenName');
  assert.equal(identity.preferSavedUsername('Student', 'ChosenName', null), 'ChosenName');
  assert.equal(identity.preferSavedUsername(null, null, 'FromSignup'), 'FromSignup');
  assert.equal(identity.preferSavedUsername('LongerThan8', null, null), 'LongerThan8');
  assert.equal(identity.preferSavedUsername('Student', 'Nova', 'Nova Student'), 'Student');
  assert.equal(identity.preferSavedUsername('', null, null), null);
  assert.equal(identity.usernameRepair('Student', 'ChosenName'), 'ChosenName');
  assert.equal(identity.usernameRepair('ChosenName', 'OtherName'), null);
  assert.equal(identity.usernameForNewAccount(''), 'Student');
  assert.equal(identity.usernameForNewAccount('LongerThan8'), 'LongerTh');

  const signed = `https://example.supabase.co/storage/v1/object/sign/avatars/${userId}/avatar-1.jpg?token=secret`;
  const fileWrite = identity.canonicalAvatarWrite('file:///tmp/photo.jpg');
  const nullWrite = identity.canonicalAvatarWrite(null);
  const signedWrite = identity.canonicalAvatarWrite(signed);
  assert.equal(fileWrite, null);
  assert.equal(nullWrite, null);
  assert.equal(signedWrite.avatar_key, `${userId}/avatar-1.jpg`);
  assert.equal(signedWrite.avatar_url.includes('token='), false);
  assert.match(signedWrite.avatar_url, /\/object\/public\/avatars\//);

  const kept = identity.preferSavedAvatar({
    serverUrl: `https://example.supabase.co/storage/v1/object/public/avatars/${userId}/avatar-1.jpg`,
    serverKey: `${userId}/avatar-1.jpg`,
    localUrl: null,
  });
  assert.equal(kept.key, `${userId}/avatar-1.jpg`);
  const restored = identity.preferSavedAvatar({
    serverUrl: 'file:///tmp/photo.jpg',
    localUrl: `https://cdn.example.test/avatar.jpg`,
  });
  assert.equal(restored.durableUrl, 'https://cdn.example.test/avatar.jpg');

  assert.equal(identity.avatarRepair(
    {url: signed, key: null},
    {key: null, durableUrl: null}
  ).avatar_url.includes('token='), false);

  await providerCases(identity);
  console.log('PASS: saved usernames and photos are not replaced by placeholders, file URIs, or expiring links');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
