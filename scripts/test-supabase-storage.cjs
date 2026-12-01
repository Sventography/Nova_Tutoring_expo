// Execute the application's Supabase configuration with platform/storage doubles.
// The SDK integration sends synthetic data to a loopback HTTP server. Run with node scripts/test-supabase-storage.cjs.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const {once} = require('node:events');
const path = require('node:path');
const vm = require('node:vm');
const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');
const ts = require(path.join(root, 'node_modules/typescript'));
const realSdk = require(path.join(root, 'node_modules/@supabase/supabase-js'));
const source = fs.readFileSync(path.join(root, 'app/lib/supabase.ts'), 'utf8');
const output = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020}}).outputText;
function configure(os, browser, env = configuredEnv(), { sdk = null, values = new Map(), transport } = {}) {
  let options;
  const calls = [];
  const storage = Object.fromEntries(['getItem', 'setItem', 'removeItem'].map(method => [method, async (key, value) => {
    if (os === 'web' && !browser) throw new ReferenceError('window is not defined');
    calls.push(method);
    if (method === 'getItem') return values.get(key) ?? null;
    if (method === 'setItem') values.set(key, value);
    if (method === 'removeItem') values.delete(key);
  }]));
  const sandbox = {exports: {}, __DEV__: false, console, URL, Response, fetch: transport, process: {env}, require(name) {
    if (name === 'react-native-url-polyfill/auto') return {};
    if (name === '@react-native-async-storage/async-storage') return {default: storage};
    if (name === 'react-native') return {Platform: {OS: os}};
    if (name === 'expo-constants') return {default: {}};
    if (name === '@supabase/supabase-js' && sdk) return {createClient(url, key, options) {
      return sdk.createClient(url, key, {...options, global: {fetch: transport, ...options.global}});
    }};
    if (name === '@supabase/supabase-js') return {createClient: (url, key, config) => {options = {url, key, ...config}; return {url, key};}};
    throw Error('Unexpected import: ' + name);
  }};
  if (browser) sandbox.window = {};
  vm.runInNewContext(output, sandbox);
  return {options, calls, exports: sandbox.exports};
}
function configuredEnv() {
  return {EXPO_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'test-placeholder'};
}
async function testAccountTransport() {
  const paths = [];
  const server = http.createServer((req, res) => {
    paths.push(new URL(req.url, 'http://localhost').pathname);
    res.writeHead(400, {'Content-Type': 'application/json'});
    res.end(JSON.stringify({message: 'Synthetic provider response'}));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const configured = {...configuredEnv(), EXPO_PUBLIC_SUPABASE_URL: origin};
  const storageKey = 'nova.supabase.auth.v3';
  const fixture = JSON.stringify({
    user: {id: 'synthetic-user'}, access_token: 'test-access', refresh_token: 'test-refresh',
    expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer',
  });
  const values = new Map([[storageKey, fixture]]);
  const transportCalls = [];
  function transport(input, init) {
    const url = new URL(input.url ?? input);
    transportCalls.push(url.origin);
    if (url.origin !== origin) throw new Error('Test blocks all non-loopback requests');
    return fetch(input, init);
  }
  try {
    for (const env of [
      {EXPO_PUBLIC_SUPABASE_URL: origin},
      {EXPO_PUBLIC_SUPABASE_ANON_KEY: 'test-key'}, {},
      {...configured, EXPO_PUBLIC_SUPABASE_URL: 'bad-url'},
      {...configured, EXPO_PUBLIC_SUPABASE_URL: 'http://auth.example.test'},
      {...configured, EXPO_PUBLIC_SUPABASE_URL: 'https://fixture:pass@auth.example.test'},
      {...configured, EXPO_PUBLIC_SUPABASE_URL: 'https://auth.example.test/?key=fixture'},
    ]) {
      const {exports, calls} = configure('ios', false, env, {sdk: realSdk, values, transport});
      const {supabase, isSupabaseConfigured} = exports;
      const session = await supabase.auth.getSession();
      const login = await supabase.auth.signInWithPassword({email: 'fixture@example.invalid', password: 'fixture-only'});
      const lookup = await supabase.from('test_records').select('id');
      assert.deepEqual(paths, [], 'Unavailable account client must not contact a provider');
      assert.deepEqual(transportCalls, [], 'Unavailable account client must never dispatch fetch');
      assert.equal(isSupabaseConfigured, false);
      assert.equal(session.data.session, null);
      assert.equal(login.error?.status, 503);
      assert.equal(lookup.status, 503);
      assert.deepEqual(calls, [], 'Saved account must survive configuration outages untouched');
      assert.equal(values.get(storageKey), fixture);
    }
    const {exports} = configure('ios', false, configured, {sdk: realSdk, values, transport});
    const {data} = await exports.supabase.auth.getSession();
    assert.equal(data.session?.user.id, 'synthetic-user');
    const login = await exports.supabase.auth.signInWithPassword({email: 'fixture@example.invalid', password: 'fixture-only'});
    assert.equal(login.error?.status, 400);
    assert.deepEqual(paths, ['/auth/v1/token']);
    assert.deepEqual(transportCalls, [origin]);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
(async () => {
  for (const [os, browser] of [['web', false], ['web', true], ['ios', false], ['android', false]]) {
    const {options, calls, exports} = configure(os, browser);
    assert.equal(exports.isSupabaseConfigured, true);
    assert.equal(options.url, 'https://abcdefghijklmnopqrst.supabase.co');
    assert.equal(options.key, 'test-placeholder');
    assert.equal(options.auth.storageKey, 'nova.supabase.auth.v3');
    assert.equal(options.auth.persistSession, true);
    assert.equal(options.auth.autoRefreshToken, true);
    const storage = options.auth.storage;
    await storage.setItem('session', 'preserved');
    assert.equal(await storage.getItem('session'), os === 'web' && !browser ? null : 'preserved');
    await storage.removeItem('session');
    assert.equal(await storage.getItem('session'), null);
    assert.deepEqual(calls, os === 'web' && !browser ? [] : ['setItem', 'getItem', 'removeItem', 'getItem']);
  }
  const missing = configure('web', true, {});
  assert.equal(missing.exports.isSupabaseConfigured, false);
  assert.equal(missing.options.url, 'https://supabase.invalid');
  assert.equal(missing.options.key, 'public-anon-key-unavailable');
  assert.equal(missing.options.auth.persistSession, false);
  assert.equal(missing.options.auth.autoRefreshToken, false);
  await testAccountTransport();
  console.log('PASS: web server never accesses AsyncStorage; browser/iOS/Android preserve session storage and auth configuration; incomplete or malformed config restores no identity, leaves saved sessions untouched and makes zero HTTP calls; corrected config restores the session and uses its provider.');
})().catch(error => {console.error(error); process.exitCode = 1;});
