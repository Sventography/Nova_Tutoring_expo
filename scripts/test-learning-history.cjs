'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');
const values = new Map();
let owner = 'a', authError, sessionReads = 0, afterRead;
const auth = {async getSession() {
  sessionReads++;
  return {data: {session: owner === null ? null : {user: {id: owner}}}, error: authError};
}};
const storage = {
  async getItem(key) {
    const previous = values.get(key) ?? null;
    await afterRead?.(key);
    return previous;
  },
  async setItem(key, value) { values.set(key, value); },
  async removeItem(key) { values.delete(key); },
};
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const source = fs.readFileSync(path.join(root,'app/_lib',name+'.ts'),'utf8');
  const {outputText} = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS}});
  const mod = {};
  new Function('exports','require',outputText)(mod, dep => {
    if (dep === '@react-native-async-storage/async-storage') return {default: storage};
    if (dep.endsWith('/lib/supabase')) return {supabase: {auth}};
    if (dep === '../../features/learning/historyStore') return load(dep);
    if (dep.startsWith('./')) return load(dep.slice(2));
    throw Error('Unexpected import ' + dep);
  });
  cache.set(name,mod);
  return mod;
}
const quiz = load('quizHistory'), focus = load('focusPractice');
const attempt = {topicId:'fixture', title:'Practice quiz', total:2, correct:1, percent:50};
const miss = {topicId:'fixture', topicTitle:'Practice quiz', question:'Fixture question?', correctAnswer:'B', chosenAnswer:'A'};
async function verify() {
  const original = JSON.stringify([attempt]);
  const oldFocus = JSON.stringify([miss]);
  values.set('@nova/quizHistory.v1',original);
  values.set('@nova/focusPractice.v1',oldFocus);
  assert.deepEqual(await quiz.getAll(),[], 'Never adopt a device-wide legacy quiz');
  assert.deepEqual(await focus.getFocusMistakes(),[], 'Never adopt a device-wide legacy mistake');
  const ownerBeforeRead = sessionReads;
  afterRead = () => { owner = 'b'; afterRead = undefined; };
  await quiz.add(attempt);
  assert.equal(sessionReads - ownerBeforeRead,1,'One session for the entire read-modify-write');
  assert.deepEqual(await quiz.getAll(),[], 'Account switch cannot copy A’s attempt into B');
  owner = 'a';
  assert.equal((await quiz.getAll()).length,1);
  await Promise.all([quiz.add({...attempt,title:'second'}, owner),quiz.add({...attempt,title:'third'}, owner)]);
  assert.equal((await quiz.getAll()).length,3);
  await Promise.all([focus.recordFocusMistake(miss,owner),focus.recordFocusMistake(miss,owner)]);
  await Promise.all([focus.recordFocusCorrect(miss,owner),focus.recordFocusCorrect(miss,owner)]);
  let item = (await focus.getFocusMistakes())[0];
  assert.equal(item.missCount,2);
  assert.equal(item.correctAfterMissCount,2);
  const aKey = '@nova/quizHistory.v1:a';
  const good = values.get(aKey);
  values.set(aKey,'broken-json');
  await assert.rejects(quiz.add(attempt));
  assert.equal(values.get(aKey),'broken-json','Unreadable data must survive a failed append');
  values.set(aKey,good);
  owner = null;
  await quiz.add(attempt,null);
  await focus.recordFocusMistake(miss,null);
  const guestBefore = [...values.entries()].filter(([key])=>key.endsWith(':guest'));
  authError = Error('session unavailable');
  await assert.rejects(quiz.clear());
  await assert.rejects(focus.recordFocusMistake(miss));
  assert.deepEqual([...values.entries()].filter(([key])=>key.endsWith(':guest')),guestBefore);
  authError = null;
  owner = 'b';
  await quiz.add(attempt,owner);
  await assert.rejects(quiz.clear('a'));
  owner = 'a';
  let entered, resume;
  const paused = new Promise(r=>{entered=r;});
  const hold = new Promise(r=>{resume=r;});
  afterRead = async () => { afterRead = undefined; entered(); await hold; };
  const pending = focus.recordFocusMistake(miss);
  await paused;
  const cleanup = load('../../features/learning/historyStore').clearLearningHistoryOwner('a');
  resume(); await Promise.all([pending,cleanup]);
  assert.deepEqual(await quiz.getAll(),[]);
  assert.deepEqual(await focus.getFocusMistakes(),[]);
  assert.equal(values.get('@nova/quizHistory.v1'),original);
  assert.equal(values.get('@nova/focusPractice.v1'),oldFocus);
  owner = 'b';
  assert.equal((await quiz.getAll()).length,1);
  assert.deepEqual([...values.entries()].filter(([key])=>key.endsWith(':guest')),guestBefore);
  console.log('PASS owner-scoped quiz and focus history, legacy isolation, concurrent saves, failures, and queued deletion.');
}
verify().catch(error => { console.error(error);process.exitCode=1; });
