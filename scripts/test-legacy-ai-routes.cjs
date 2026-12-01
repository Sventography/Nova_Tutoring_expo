'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(name, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const module = {exports: {}};
  const use = id => {
    assert.ok(Object.hasOwn(dependencies, id), name + ' tried to load ' + id);
    return dependencies[id];
  };
  new Function('require', 'module', 'exports', code)(use, module, module.exports);
  return module.exports;
}

async function run() {
  const Redirect = () => {};
  for (const name of ['app/screens/Ask.tsx', 'app/_screens/Ask.tsx', 'app/_disabled/ask.tsx']) {
    const route = load(name, {'expo-router': {Redirect}, 'react/jsx-runtime': {jsx: (type,props) => ({type,props})}});
    assert.deepEqual(route.default(), {type: Redirect, props: {href: '/ask'}});
  }
  const unread = new Proxy({}, {get() { throw Error('Legacy handler read private input'); }});
  for (const name of ['nova-backend/app/api/ask/route.ts', 'nova-backend/src/app/api/ask/route.ts']) {
    assert.equal((await load(name).POST(unread)).status, 410);
  }
  for (const name of ['app/_lib/askHandlers.ts', 'src/lib/askHandlers.ts']) {
    await assert.rejects(load(name).handleAskSubmit(unread), /Open Ask Nova/);
  }
  const voice = load('app/_lib/voice.ts');
  await assert.rejects(voice.startRecording(), /unavailable/);
  await assert.rejects(voice.stopAndSend(), /unavailable/);
  await assert.rejects(load('src/lib/voice.ts').uploadAudio(unread), /unavailable/);
  const helper = load('app/utils/ask.ts', {'expo-constants': {default: {expoConfig: {extra: {backendBase: 'https://example.invalid/'}}}}});
  assert.equal(helper.BACKEND_URL, 'https://example.invalid');
  assert.equal((await helper.askNova(unread)).ok, false);

  const routes = [];
  const app = {use(middleware) { routes.push(middleware); }, post(url,fn) {routes.push({url, fn});}, get() {}, listen() {}};
  let parserInstalled = false;
  const parser = () => {};
  const express = Object.assign(() => app, {json: () => {parserInstalled = true; return parser;}});
  load('server/server/index.ts', {express: {default: express}, cors: {default: () => () => {}},
    dotenv: {default: {config() {}}}, stripe: {default: function Stripe() {}}});
  const ask = routes.find(route => route.url === '/api/ask');
  assert.ok(ask, 'Legacy Express service keeps the Ask route retired');
  assert.equal(parserInstalled, false, 'Retired route service never installs a request body parser');
  const response = {status(code) {this.code = code; return this;}, json() {return this;}};
  ask.fn(unread,response);
  assert.equal(response.code,410);
  load('server/server/routes/ask.ts', {express: {Router: () => app}});
  response.code = 0;
  routes.find(route => route.url === '/ask').fn(unread,response);
  assert.equal(response.code,410);
  console.log('PASS legacy Expo redirects, retired Ask and voice helpers, Next route handlers and Express before body parsing.');
}
run().catch(error => {console.error(error); process.exitCode = 1;});
