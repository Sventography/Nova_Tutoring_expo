// Run with node --test scripts/test-relax-audio.cjs after npm ci.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const React = require('react');
const Renderer = require('react-test-renderer');
const ts = require('typescript');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'components/SoundBar.tsx'), 'utf8');
const {outputText} = ts.transpileModule(source, {compilerOptions: {
  jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
}});

async function fixture() {
  const sounds = [];
  let leaveRoute, enterRoute, stateChange, tree;
  const appState = {
    currentState: 'active',
    addEventListener(_event, callback) { stateChange = callback; return { remove() { stateChange = null; } }; },
  };
  function useFocusEffect(effect) {
    React.useEffect(() => {
      enterRoute = () => { leaveRoute = effect(); };
      enterRoute();
      return () => leaveRoute?.();
    }, [effect]);
  }
  class Sound {
    constructor() { sounds.push(this); this.plays = 0; this.unloads = 0; }
    async loadAsync(_source, options) {
      await new Promise((resolve, reject) => { this.finish = resolve; this.fail = reject; });
      if (options.shouldPlay) this.plays++;
    }
    async setStatusAsync(options) { if (options.shouldPlay) this.plays++; }
    async stopAsync() {}
    async unloadAsync() { this.unloads++; await this.unloadGate; }
  }
  const deps = {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    'expo-router': {useFocusEffect}, 'react-native': {AppState: appState, View: 'View', Text: 'Text', Pressable: 'Pressable'},
    'expo-av': {Audio: {Sound, setAudioModeAsync: async () => {}}, InterruptionModeIOS: {}, InterruptionModeAndroid: {}},
  };
  const exported = {};
  vm.runInNewContext(outputText, {exports: exported, require(id) {
    if (id.endsWith('.mp3')) return id;
    assert.ok(deps[id], 'unexpected test dependency ' + id);
    return deps[id];
  }});
  const act = Renderer.act;
  await act(async () => { tree = Renderer.create(React.createElement(exported.default)); });
  return {
    sounds,
    async press(n) { await act(async () => { tree.root.findAllByType('Pressable')[n].props.onPress(); }); },
    async finish(n) { await act(async () => { sounds[n].finish(); }); },
    async fail(n) { await act(async () => { sounds[n].fail(new Error('synthetic audio failure')); }); },
    async blur() { await act(async () => { leaveRoute?.(); }); },
    async focus() { await act(async () => { enterRoute?.(); }); },
    async background() { await act(async () => { appState.currentState = 'background'; stateChange?.('background'); }); },
    async unmount() { await act(async () => { tree.unmount(); }); },
    label(n) { return tree.root.findAllByType('Pressable')[n].findByType('Text').children.join(''); },
    errors() { return tree.root.findAllByProps({accessibilityRole: 'alert'}).map(node => node.children.join('')); },
  };
}

test('leaving while a looping track loads never starts the sound', async () => {
  const app = await fixture();
  await app.press(0);
  await app.unmount();
  await app.finish(0);
  assert.equal(app.sounds[0].plays, 0);
  assert.equal(app.sounds[0].unloads, 1);
});

test('the latest track wins out of order and Stop releases it', async () => {
  const app = await fixture();
  await app.press(0);
  await app.press(1);
  await app.finish(1);
  await app.finish(0);
  assert.deepEqual(app.sounds.map(s => [s.plays, s.unloads]), [[0, 1], [1, 0]]);
  assert.equal(app.label(1), 'Stop Ocean');
  await app.press(1);
  assert.equal(app.label(1), 'Play Ocean');
  assert.equal(app.sounds[1].unloads, 1);
  await app.unmount();
});

test('blur stops an active loop and background cancels a pending one', async () => {
  const app = await fixture();
  await app.press(0);
  await app.finish(0);
  await app.blur();
  assert.equal(app.sounds[0].unloads, 1);
  await app.focus();
  assert.equal(app.label(0), 'Play Calm');
  await app.press(2);
  await app.background();
  await app.finish(1);
  assert.equal(app.sounds[1].plays, 0);
  assert.equal(app.sounds[1].unloads, 1);
  await app.unmount();
});

test('a failed load offers a retry and releases the failed sound', async () => {
  const app = await fixture();
  await app.press(3);
  await app.fail(0);
  assert.equal(app.errors().length, 1);
  assert.equal(app.sounds[0].unloads, 1);
  assert.equal(app.label(3), 'Play Rain');
  await app.press(3);
  await app.finish(1);
  assert.equal(app.sounds[1].plays, 1);
  assert.equal(app.errors().length, 0);
  await app.unmount();
});

test('Stop during loading cancels the original request and stale failures stay silent', async () => {
  const app = await fixture();
  await app.press(1);
  await app.press(1);
  await app.finish(0);
  assert.deepEqual([app.sounds[0].plays, app.sounds[0].unloads], [0, 1]);
  await app.press(2);
  await app.press(3);
  await app.fail(1);
  await app.finish(2);
  assert.equal(app.errors().length, 0);
  assert.equal(app.label(3), 'Stop Rain');
  await app.unmount();
});

test('rapid track changes wait for an earlier playing loop to unload', async () => {
  const app = await fixture();
  await app.press(0);
  await app.finish(0);
  let release;
  app.sounds[0].unloadGate = new Promise(done => { release = done; });
  await app.press(1);
  await app.press(2);
  assert.equal(app.sounds.length, 1);
  await Renderer.act(async () => { release(); });
  assert.equal(app.sounds.length, 2);
  await app.finish(1);
  assert.equal(app.label(2), 'Stop Fireplace');
  await app.unmount();
});
