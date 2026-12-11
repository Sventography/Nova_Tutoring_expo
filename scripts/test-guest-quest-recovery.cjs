'use strict';
// Run the actual Coins and DailyQuests providers with deterministic hooks/storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const compiled = new Map();
function compile(file) {
  if (!compiled.has(file)) compiled.set(file, ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  return compiled.get(file);
}
function app(values, fault = () => {}, signed = {}) {
  const hooks = new Map(), effects = [], modules = new Map(), events = new Map();
  let component, cursor, dirty = false, coins, quests;
  const storage = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => { await fault('before', key, value); values.set(key, value); await fault('after', key, value); },
    removeItem: async key => values.delete(key),
    multiRemove: async keys => keys.forEach(key => values.delete(key)),
  };
  const slot = () => { const list = hooks.get(component); const i = cursor++; return [list, i]; };
  function effect(fn, deps) {
    const [list, i] = slot(), previous = list[i];
    if (!previous || deps.some((x, k) => !Object.is(x, previous.deps[k]))) {
      list[i] = { deps, cleanup: previous?.cleanup };
      effects.push(() => { list[i].cleanup?.(); list[i].cleanup = fn(); });
    }
  }
  const react = {
    createContext: () => ({ Provider: 'Provider' }),
    useRef(value) { const [list,i] = slot(); return list[i] ??= { current: value }; },
    useState(value) { const [list,i] = slot(); list[i] ??= { value: typeof value === 'function' ? value() : value };
      return [list[i].value, next => { list[i].value = typeof next === 'function' ? next(list[i].value) : next; dirty = true; }]; },
    useMemo(fn) { cursor++; return fn(); }, useCallback(fn) { cursor++; return fn; },
    useEffect: effect, useLayoutEffect: effect,
  };
  function load(file) {
    file = path.resolve(file);
    if (modules.has(file)) return modules.get(file);
    const out = {}; modules.set(file, out);
    const requireFixture = name => {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx: (_tag, props) => props };
      if (name === 'react-native') return {
        AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
        DeviceEventEmitter: {
          emit: (name, data) => (events.get(name) ?? []).forEach(fn => fn(data)),
          addListener: (name, fn) => { const listeners = events.get(name) ?? []; listeners.push(fn); events.set(name,listeners);
            return { remove: () => events.set(name, listeners.filter(f => f !== fn)) }; },
        },
      };
      if (name === '@react-native-async-storage/async-storage') return { default: storage };
      if (name.endsWith('/UserContext')) return { useUser: () => ({ supabaseUserId: signed.owner ?? null, ready: true,
        session: signed.owner ? { user: {id:signed.owner}, access_token:'token-'+signed.owner } : null }) };
      if (name.endsWith('/CoinsContext')) return { useCoins: () => coins };
      if (name.endsWith('/toast')) return {showToast() {}};
      if (name.endsWith('/supabase')) return {};
      if (name.endsWith('/profileReadBatch')) return { batchProfileRead: async owner => ({ data: {id:owner,coins:signed.balance??37} }) };
      if (name.endsWith('/useLegendaryCompanions')) return { useLegendaryCompanions: () => ({ calculateCoinReward: n => ({ totalCoins:n }) }) };
      if (name.endsWith('/dailyQuestClient')) throw Error('Guests must not contact wallet servers');
      const resolved = path.resolve(path.dirname(file), name);
      return load(resolved + (fs.existsSync(resolved + '.ts') ? '.ts' : '.tsx'));
    };
    // The module contains a transport import even for guests; keep parsing real, forbid requests.
    const wrappedRequire = name => name.endsWith('/dailyQuestClient') ? {
      ...load('app/_lib/dailyQuestClient.ts'), fetchDailyQuests: signed.request ?? (() => { throw Error('Unexpected guest request'); }),
    } : requireFixture(name);
    vm.runInNewContext(compile(file), { exports: out, require: wrappedRequire,
      console: { warn() {} }, Date, URL, AbortController, setTimeout, clearTimeout,
      setInterval: () => 1, clearInterval() {}, __DEV__: false });
    return out;
  }
  const coinModule = load('app/context/CoinsContext.tsx'), questModule = load('app/context/DailyQuestsContext.tsx');
  function render() {
    dirty = false;
    component = 'coins'; cursor = 0; if (!hooks.has(component)) hooks.set(component, []);
    coins = coinModule.CoinsProvider({ children: null }).value;
    component = 'quests'; cursor = 0; if (!hooks.has(component)) hooks.set(component, []);
    quests = questModule.DailyQuestsProvider({ children: null }).value;
    if (signed.includeLogin) {
      component='login';cursor=0;if(!hooks.has(component))hooks.set(component,[]);
      load('app/hooks/useDailyLoginReward.ts').default();
    }
    while (effects.length) effects.shift()();
  }
  async function settle() { for (let i=0;i<300;i++) { await Promise.resolve(); if (dirty) render(); } }
  return { render, settle, get coins() { return coins; }, get quests() { return quests; },
    emit: (type, amount=20) => (events.get('nova:daily-quest-progress') ?? []).forEach(fn => fn({type,amount})),
    close: () => { for (const list of hooks.values()) for (const h of list) h?.cleanup?.(); },
  };
}
const META = '@nova/coins:guest:v4:meta:v2';
async function eligible(instance) {
  instance.render(); await instance.settle();
  for (const type of ['quiz_completed','quiz_correct','quiz_score_80']) instance.emit(type);
  await instance.settle();
  assert.equal(instance.quests.allComplete, true);
}
async function run() {
  const loginValues=new Map([['@nova/coins:guest:v4','37']]);
  let loginApp=app(loginValues,(when,key)=>{
    if(when==='before'&&key==='@nova/dailyLoginReward.v1:guest')throw Error('daily marker interrupted');
  },{includeLogin:true});
  loginApp.render();await loginApp.settle();loginApp.close();
  loginApp=app(loginValues,undefined,{includeLogin:true});loginApp.render();await loginApp.settle();
  assert.equal(loginApp.coins.coins,42,'daily login must not repay after a lost display marker and restart');loginApp.close();
  // No successful write means the board must stay claimable and retry pays once.
  const beforeValues = new Map([['@nova/coins:guest:v4','37']]); let failBefore = true;
  const beforeApp = app(beforeValues, (when,key) => {
    if (failBefore && when==='before' && key===META) throw Error('wallet unavailable');
  });
  await eligible(beforeApp);
  await assert.rejects(beforeApp.quests.claimQuest('complete_quiz'),/wallet unavailable/);
  await beforeApp.settle(); assert.equal(beforeApp.quests.quests[0].claimed,false);
  assert.equal(beforeValues.has(META),false);
  failBefore=false;
  await beforeApp.quests.claimQuest('complete_quiz'); await beforeApp.settle();
  assert.equal(beforeApp.coins.coins,37+beforeApp.quests.quests[0].rewardCoins); beforeApp.close();
  // Storage commits but loses its acknowledgment. Retry and restart must never pay twice.
  for (const bonus of [false, true]) {
    const values = new Map([['@nova/coins:guest:v4','37']]); let lost = true;
    let instance = app(values, (when,key) => {
      if (lost && when === 'after' && key === META) { lost = false; throw Error('lost wallet acknowledgment'); }
    });
    await eligible(instance);
    const reward = bonus ? instance.quests.bonusRewardCoins : instance.quests.quests[0].rewardCoins;
    const claim = () => bonus ? instance.quests.claimBonus() : instance.quests.claimQuest('complete_quiz');
    await assert.rejects(claim(), /lost wallet acknowledgment/); await instance.settle();
    assert.equal(JSON.parse(values.get(META)).value, 37 + reward);
    instance.close(); instance = app(values); instance.render(); await instance.settle();
    await claim(); await instance.settle();
    assert.equal(instance.coins.coins, 37 + reward, 'replayed guest credit must not increase balance');
    assert.equal(bonus ? instance.quests.bonusClaimed : instance.quests.quests[0].claimed, true);
    instance.close();
  }
  // Crash after wallet credit but before the separate display receipt. On relaunch it is recoverable.
  const values = new Map([['@nova/coins:guest:v4','37']]); let blocked = false;
  let instance = app(values, (when,key,value) => {
    if (blocked && when === 'before' && key.startsWith('@nova/dailyQuests.v1:') && JSON.parse(value).claimed.complete_quiz)
      throw Error('display write interrupted');
  });
  await eligible(instance); blocked = true;
  const reward = instance.quests.quests[0].rewardCoins;
  await assert.rejects(instance.quests.claimQuest('complete_quiz'), /display write interrupted/);
  assert.equal(JSON.parse(values.get(META)).value,37+reward,'wallet must commit before the display marker');
  instance.close(); instance = app(values); instance.render(); await instance.settle();
  await Promise.all([instance.quests.claimQuest('complete_quiz'),instance.quests.claimQuest('complete_quiz')]);
  await instance.settle(); assert.equal(instance.coins.coins,37+reward); instance.close();
  console.log('PASS actual guest providers: lost acknowledgment, restart, interrupted display receipt and double tap for quests/bonus');

  for (const bonus of [false,true]) {
    let claimed=false, lose=true, calls=0, releaseClaim;
    const gate = new Promise(resolve=>{releaseClaim=resolve;});
    const signed = {owner:'A',balance:37,request:async (_token,claim) => {
      let status='status',coins_awarded=0;
      if (claim) {
        calls++; await gate;
        if (!claimed) { claimed=true; signed.balance+=bonus?40:20; status='applied'; coins_awarded=bonus?40:20; }
        else status='duplicate';
        if (lose) {lose=false;throw Error('lost server response');}
      }
      return {status,dateKey:'2026-12-10',coins_awarded,balance:signed.balance,
        quests:['complete_quiz','quiz_correct_10','quiz_score_80'].map(id=>({id,target:1,rewardCoins:20,progress:1,claimed:!bonus&&claimed&&id==='complete_quiz'})),
        bonusClaimed:bonus&&claimed,bonusRewardCoins:40};
    }};
    const values=new Map(); let signedApp=app(values,undefined,signed);
    signedApp.render(); await signedApp.settle();
    const claim=()=>bonus?signedApp.quests.claimBonus():signedApp.quests.claimQuest('complete_quiz');
    const first=claim().catch(error=>error); assert.equal(await claim(),0);
    releaseClaim(); assert.match((await first).message,/lost server response/); await signedApp.settle();
    assert.equal(calls,1); assert.equal(await claim(),0); await signedApp.settle();
    assert.equal(calls,2); assert.equal(signedApp.coins.coins,bonus?77:57);
    signedApp.close(); signedApp=app(values,undefined,signed); signedApp.render(); await signedApp.settle();
    assert.equal(bonus?signedApp.quests.bonusClaimed:signedApp.quests.quests[0].claimed,true);
    assert.equal(signedApp.coins.coins,bonus?77:57); signedApp.close();
  }
  console.log('PASS actual signed-in providers: double tap, dropped server reply, retry and restart for quest/bonus (synthetic server)');

  // A status read holds the queue. Switching owners must cancel a claim queued
  // with the old token BEFORE that claim can make a request.
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const requests = [];
  const signed = {owner:'A', request: async (token,claim) => {
    requests.push({token,claim});
    if (requests.length === 1) await gate;
    return { status:'status',dateKey:'2026-12-10',coins_awarded:0,balance:37,
      quests: ['complete_quiz','quiz_correct_10','quiz_score_80'].map(id=>({id,target:1,rewardCoins:20,progress:1,claimed:false})),
      bonusClaimed:false,bonusRewardCoins:40 };
  }};
  const accountApp = app(new Map(), undefined, signed); accountApp.render(); await accountApp.settle();
  const queued = accountApp.quests.claimQuest('complete_quiz').catch(error=>error);
  signed.owner='B'; accountApp.render(); release(); await accountApp.settle();
  assert.match((await queued).message,/Account changed/);
  assert.equal(requests.filter(r=>r.token==='token-A' && r.claim).length,0,'old queued claim must never be sent');
  assert.ok(requests.some(r=>r.token==='token-B' && !r.claim)); accountApp.close();
  console.log('PASS queued signed-in claim canceled before transport after account switch');

  const walletExports = {};
  vm.runInNewContext(compile('app/_lib/guestWallet.ts'), {exports:walletExports,Date});
  const {withGuestCredit,readGuestWallet,writeGuestWallet} = walletExports;
  const walletStore = new Map();
  const io = { getItem:async k=>walletStore.get(k)??null, setItem:async(k,v)=>walletStore.set(k,v) };
  let wallet = {value:37,discovery:{legacy:'keep'},quiz:'keep-quiz',certificates:['keep-cert'],achievements:['keep-achievement']};
  for (const id of ['complete_quiz','quiz_correct_10','quiz_score_80','bonus']) {
    const reason = id==='bonus' ? 'daily_quest_bonus' : 'daily_quest';
    wallet=withGuestCredit(wallet,wallet.value+20,reason,undefined,{dateKey:'2026-12-10',questId:id});
    assert.equal(withGuestCredit(wallet,wallet.value+20,reason,undefined,{dateKey:'2026-12-10',questId:id}),wallet);
  }
  await writeGuestWallet(io,wallet); wallet=await readGuestWallet(io);
  assert.equal(wallet.value,117); assert.equal(wallet.dailyQuests.ids.length,4);
  assert.equal(wallet.quiz,'keep-quiz'); assert.equal(wallet.discovery.legacy,'keep');
  assert.equal(wallet.certificates[0],'keep-cert'); assert.equal(wallet.achievements[0],'keep-achievement');
  wallet=withGuestCredit(wallet,137,'daily_quest',undefined,{dateKey:'2026-12-11',questId:'complete_quiz'});
  assert.equal(wallet.dailyQuests.ids.length,1);
  assert.throws(()=>withGuestCredit(wallet,157,'daily_quest',undefined,{dateKey:'2026-12-10',questId:'quiz_score_80'}),/day changed/);
  walletStore.set(META,JSON.stringify({walletVersion:1,value:137,dailyQuests:{dateKey:'2026-12-11',ids:['made-up']}}));
  await assert.rejects(readGuestWallet(io),/Invalid guest quest receipt/);
  console.log('PASS bounded daily receipts, day rollover, stale callback rejection, historical wallet preservation and malformed receipt refusal');
}
run().catch(error => { console.error(error); process.exitCode=1; });
