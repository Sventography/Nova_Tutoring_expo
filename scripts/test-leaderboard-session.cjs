// No network or credentials required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'app/services/leaderboard.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }, reportDiagnostics: true });
assert.equal(compiled.diagnostics.length, 0);
const filter = {};
const filterSource = fs.readFileSync(path.join(root, 'app/_lib/usernameFilter.ts'), 'utf8');
const filterCode = ts.transpileModule(filterSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
vm.runInNewContext(filterCode, { exports: filter, process: { env: {} }, require(name) {
  assert.equal(name, '../../shared/username_filter_words.json');
  return { default: require(path.join(root, 'shared/username_filter_words.json')) };
} });
const calls = [];
const sent = [];
const response = { data: [{ user_id: 'fixture', coins: 5 }], error: null };
const query = {
  select(columns) { calls.push(['select', columns]); return this; },
  order(column, options) { calls.push(['order', column, options.ascending]); return this; },
  limit(count) { calls.push(['limit', count]); return Promise.resolve(response); },
  upsert(payload, options) { sent.push({...payload}); calls.push(['upsert', payload.user_id, options.onConflict]); return Promise.resolve(response); },
};
const loaded = {};
vm.runInNewContext(compiled.outputText, { exports: loaded, require(name) {
  if (name === '../_lib/usernameFilter') return filter;
  assert.equal(name, '../lib/supabase', 'Leaderboard must use the shared auth client');
  return { supabase: { from(table) { calls.push(['from', table]); return query; } } };
} });
(async () => {
  assert.equal(await loaded.lbTop(20), response);
  assert.deepEqual(calls.splice(0), [['from', 'coins_leaderboard'], ['select', 'user_id, display_name, avatar_url, coins'], ['order', 'coins', false], ['limit', 20]]);
  assert.equal(await loaded.lbUpsert({ user_id: 'fixture', display_name: 'Test', coins: 5 }), response);
  assert.deepEqual(calls, [['from', 'coins_leaderboard'], ['upsert', 'fixture', 'user_id']]);
  assert.deepEqual(sent[0], { user_id: 'fixture', display_name: 'Test', coins: 5 });
  assert.equal(await loaded.lbUpsert({ user_id: 'fixture', display_name: 'nova.support', coins: 6 }), response);
  assert.deepEqual(sent[1], { user_id: 'fixture', coins: 6 });
  console.log('PASS: leaderboard uses shared authenticated client and preserves existing queries.');
})().catch(error => { console.error(error); process.exitCode = 1; });
