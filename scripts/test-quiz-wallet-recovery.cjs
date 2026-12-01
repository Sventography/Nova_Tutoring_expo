'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function modules(entry = "features/quiz/guestQuizRewards.ts") {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const mod = {exports: {}};
    const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
    }).outputText;
    new Function('module','exports','require',src)(mod, mod.exports,
      child => load(path.resolve(path.dirname(file), child + '.ts')));
    cache.set(file, mod.exports);
    return mod.exports;
  }
  return load(path.join(__dirname,'..',entry));
}

async function run() {
  const quiz = modules();
  const coins = '@nova/coins:guest:v4';
  const meta = coins + ':meta:v2';
  const values = new Map([[coins, '37']]);
  let failure;
  const storage = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key,value) => {
      if (key === meta && failure === 'before') throw Error('interrupted before commit');
      values.set(key,value);
      if (key === meta && failure === 'after') throw Error('lost acknowledgment');
      if (key === coins && failure === 'mirror') throw Error('mirror unavailable');
    },
  };
  const legacy = quiz.emptyState();
  legacy.dailyBaseCoinsEarned = 5;
  legacy.perfectBonusTopicIds = ['history'];
  values.set(quiz.LEGACY_QUIZ_KEY, JSON.stringify(legacy));
  const answer = (quiz, key, current = () => true) => quiz.awardGuestQuiz(storage, 'math', 'correct', key, n => n, current);
  const balance = () => JSON.parse(values.get(meta)).value;
  failure = 'before';
  await assert.rejects(answer(quiz, 'one'), /before commit/);
  failure = 'after';
  await assert.rejects(answer(quiz, 'one'), /lost acknowledgment/);
  const restarted = modules();
  failure = 'mirror';
  assert.equal((await answer(restarted, 'one')).reason, 'duplicate');
  assert.equal(balance(), 42);
  assert.equal((await answer(restarted,'two')).reason,'awarded');
  assert.equal(balance(), 47);
  failure = undefined;
  const answers = await Promise.all(Array.from({length:8}, () => answer(restarted, 'same')));
  assert.equal(answers.filter(a => a.reason === 'awarded').length, 1);
  assert.equal((await restarted.readGuestQuiz(storage)).dailyBaseCoinsEarned,20);
  const perfect = topic => restarted.awardGuestQuiz(storage, topic, 'perfect','perfect', n => n, () => true);
  assert.equal((await perfect('history')).reason,'duplicate');
  assert.deepEqual((await Promise.all([perfect('math'),perfect('math')])).map(x=>x.coinsAwarded).sort(), [0,50]);
  assert.equal(balance(), 102);
  await assert.rejects(answer(restarted, 'switched', () => false),/session changed/);
  await Promise.all(Array.from({length:30}, (_,i) => answer(restarted, 'retake' + i)));
  assert.equal(balance(), 187);
  values.set('old-cert','legacy receipt');
  const cert = k => restarted.awardGuestCertificate(storage,k,500,() => true);
  assert.equal(await cert('old-cert'),false);
  assert.deepEqual(await Promise.all([cert('new-cert'),cert('new-cert')]),[true,false]);
  assert.equal(balance(),687);
  assert.equal((await restarted.readGuestQuiz(storage)).topicBaseCoinsEarned.math,100);
  const {withStorageLock} = modules("features/storage/withStorageLock.ts");
  const {readGuestWallet, writeGuestWallet, withGuestCredit} = modules("app/_lib/guestWallet.ts");
  const unlock = () => withStorageLock(meta, async () => {
    const wallet = await readGuestWallet(storage);
    const credited = withGuestCredit(wallet, wallet.value + 45, 'achievement', 'first-quiz');
    if (credited !== wallet) await writeGuestWallet(storage, credited);
  });
  await Promise.all([unlock(), unlock()]);
  assert.equal(balance(),732);
  const saved = await readGuestWallet(storage);
  assert.deepEqual(saved.achievements,['first-quiz']);
  assert.deepEqual(saved.certificates,['new-cert']);
  assert.equal(JSON.parse(saved.quiz).answerReceipts.length,20);
  console.log('PASS guest quiz interrupted commit, lost acknowledgment, process restart, mirror failure, concurrent answers/perfect/certificate/achievement, legacy quota and session switch');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
