'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'metro.config.js'), 'utf8');
function version(env) {
  const context = {
    module: {exports: {}}, __dirname: root, process: {env},
    require(name) {
      if (name === 'expo/metro-config') {
        return {getDefaultConfig: () => ({cacheVersion: 'expo-default', resolver: {assetExts: []}, server: {}})};
      }
      if (name === './compat/metro-watcher-events.cjs') return require(path.join(root, 'compat/metro-watcher-events.cjs'));
      return require(name);
    },
  };
  vm.runInNewContext(source, context);
  return context.module.exports.cacheVersion;
}

const url = 'EXPO_PUBLIC_SUPABASE_URL';
const mode = 'EXPO_PUBLIC_ISOLATED_PREVIEW';
const a = {[url]: 'https://a.invalid', [mode]: 'true'};
const b = {[url]: 'https://b.invalid', [mode]: 'false'};
assert.notEqual(version(a), version({...a, [url]: b[url]}));
assert.notEqual(version(a), version({...a, [mode]: b[mode]}));
assert.notEqual(version(a), version({[url]: a[url]}));
assert.equal(version(a), version({[mode]: 'true', [url]: a[url], PRIVATE_FIXTURE: 'irrelevant'}));
assert.ok(version(a).startsWith('expo-default'));
assert.ok(!version(a).includes(a[url]));
console.log('PASS Metro isolates changed or removed public build inputs and reuses equivalent configurations.');
