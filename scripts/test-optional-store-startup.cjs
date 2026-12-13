'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');
function load(file, imports, globals = {}) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const compiled = ts.transpileModule(source, {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }});
  const exports = {};
  vm.runInNewContext(compiled.outputText, {
    require: imports, exports, process: {env: {}}, __DEV__: false, console, ...globals,
  }, {filename: file});
  return exports;
}

const tick = () => new Promise(resolve => setImmediate(resolve));

// Execute the actual provider and Island panel with isolated hooks and synthetic I/O.
function renderer() {
  let cursor, dirty, mounted = false;
  const slots = [], effects = [];
  const memo = (fn, deps) => {
    const index = cursor++;
    const old = slots[index];
    if (!old || deps.some((v, i) => !Object.is(v, old.deps[i]))) {
      slots[index] = {deps, value: fn(old?.value)};
    }
    return slots[index].value;
  };
  const effect = (fn, deps) => memo(old => {
    effects.push(() => { old?.cleanup?.(); state.cleanup = fn(); });
    const state = {};
    return state;
  }, deps);
  const hooks = {
    createContext: () => ({Provider: 'Provider'}),
    useState(initial) {
      const i = cursor++;
      slots[i] ??= {value: initial};
      return [slots[i].value, next => {
        const value = typeof next === 'function' ? next(slots[i].value) : next;
        if (!Object.is(value, slots[i].value)) { slots[i].value = value; dirty = true; }
      }];
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= {current: initial}; },
    useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps),
    useEffect: effect, useLayoutEffect: effect,
  };
  return {
    hooks,
    async render(component) {
      let tree;
      for (let i = 0; i < 12; i++) {
        cursor = 0; dirty = false; tree = component();
        while (effects.length) effects.shift()();
        await tick();
        if (!dirty) break;
      }
      mounted = true;
      return tree;
    },
    dispose() {
      if (mounted) slots.forEach(slot => slot.value?.cleanup?.());
    },
  };
}
const jsx = (type, props) => ({type, props});
const runtime = {jsx, jsxs: jsx};
function requireMapped(modules) {
  return name => {
    assert.ok(name in modules, 'unexpected import ' + name);
    return modules[name];
  };
}

async function privacyChoices() {
  const values = new Map(), methods = [];
  let session = null, granted = false, offline = false, failIdRemoval = true, forceServerEligible = false;
  function device() {
    const r = renderer();
    const {useAskPrivacy} = load('app/_lib/askPrivacy.ts', requireMapped({
      '../../features/privacy/eligibility': load('features/privacy/eligibility.ts', requireMapped({})),
      react:r.hooks, '../utils/ask':{BACKEND_URL:'https://example.invalid'},
      '@react-native-async-storage/async-storage':{default:{
        getItem:async key => values.get(key), setItem:async (key, value) => values.set(key, value),
        removeItem:async key => {
          if (key === guestId && failIdRemoval) throw Error('device storage unavailable');
          values.delete(key);
        },
      }},
    }), {fetch:async (url, options) => {
      assert.ok(url.endsWith('/api/ask/consent'));
      methods.push(options.method);
      if (offline) throw Error('offline');
      const claim = session?.user?.app_metadata?.nova_ai_eligible === true || forceServerEligible;
      if ((options.method === 'GET' || options.method === 'PUT') && !claim) {
        return {ok:false, status:403, json:async () => ({ok:false, code:'AI_INELIGIBLE'})};
      }
      if (options.method === 'PUT') granted = true;
      if (options.method === 'DELETE') granted = false;
      return {ok:true, json:async () => ({ok:true, disclosure_version:'ask-openai-v1', granted})};
    }});
    return {render:() => r.render(() => useAskPrivacy(session)), dispose:r.dispose};
  }
  const guestId = '@nova/guest-ai-installation-id.v1';
  const survivorKeys = ['@nova/journal/v1/guest', '@nova/journal/v1/guest/draft',
    '@nova/coins:guest:v4', '@nova/guest-ai-installation-id.v1-other'];
  for (const key of [guestId, ...survivorKeys]) values.set(key, 'synthetic');
  let app = device();
  assert.equal((await app.render()).granted, false);
  assert.equal(values.has(guestId), true, 'storage failure cannot crash local learning');
  failIdRemoval = false;
  app.dispose(); app = device();
  assert.equal((await app.render()).granted, false);
  assert.equal(values.has(guestId), false, 'removal retries on the next launch');
  for (const key of survivorKeys) assert.equal(values.get(key), 'synthetic');
  session = {access_token:'fixture', user:{id:'fixture', is_anonymous:true, app_metadata:{nova_ai_eligible:true}}};
  assert.equal((await app.render()).eligible, false);
  assert.deepEqual(methods, [], 'anonymous sessions do not ask the tutoring service');
  session = {access_token:'fixture', user:{id:'fixture', user_metadata:{nova_ai_eligible:true}}};
  let blocked = await app.render();
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.failure, 'ineligible');
  assert.deepEqual(methods, ['GET'], 'a signed-in account still asks the server');
  forceServerEligible = true;
  await blocked.change('GET');
  blocked = await app.render();
  assert.equal(blocked.eligible, true, 'a server grant counts even when the cached token is old');
  assert.equal(blocked.granted, false);
  assert.equal(blocked.failure, '');
  forceServerEligible = false;
  session.user.app_metadata = {nova_ai_eligible:true};
  methods.length = 0;
  let choice = await app.render();
  assert.equal(choice.granted, false);
  assert.deepEqual(methods, ['GET']);
  await choice.change('PUT');
  choice = await app.render();
  assert.equal(choice.granted, true);
  assert.equal(await choice.authorize(), true);
  offline = true;
  await choice.change('DELETE');
  assert.equal(await choice.authorize(), false, 'even the old render is paused after withdrawal');
  choice = await app.render();
  assert.equal(choice.granted, false);
  assert.equal(values.size, survivorKeys.length + 1, 'withdrawal survives restart');
  app.dispose(); app = device();
  offline = false;
  assert.equal((await app.render()).granted, false);
  assert.equal(methods.at(-1), 'DELETE');
  assert.equal(values.size, survivorKeys.length);
  assert.equal(granted, false);
  app.dispose();
}

async function plans() {
  const rendererState = renderer();
  let permission = false;
  let owner = null, nextCatalog = null, reconciliations = 0;
  const reads = [];
  const plans = load('app/_lib/aiPlans.ts', requireMapped({}));
  const db = {from(table) {
    reads.push(table);
    const result = table === 'ai_subscriptions' ? {data: {status: 'active', plan_id: 'plus'}} :
      table === 'ai_usage_periods' ? {data: {questions_used: 7}} : {data: null};
    const builder = {
      select() {return this;}, eq() {return this;}, lte() {return this;}, gt() {return this;},
      order() {return this;}, limit() {return this;}, maybeSingle() {return this;},
      then(ok, fail) {return (table === 'ai_plans' && nextCatalog || Promise.resolve(result)).then(ok, fail);},
    };
    return builder;
  }};
  const {AiPlanProvider} = load('app/context/AiPlanContext.tsx', requireMapped({
    react: rendererState.hooks, 'react/jsx-runtime': runtime,
    'react-native': {AppState: {addEventListener: () => ({remove() {}})}},
    '../lib/supabase': {supabase: db}, '../_lib/aiPlans': plans,
    '../_lib/askPrivacy': {useAskPrivacy: () => ({granted: permission})},
    './UserContext': {useUser: () => ({supabaseUserId: owner, ready: true})},
    '../_lib/aiSubscriptionIap': {refreshNovaAiSubscriptionOnServer: () => {reconciliations++;}},
    '../_lib/profileReadBatch': {batchProfileRead: (_user, columns, run) => run(columns)},
  }));
  const render = async () => (await rendererState.render(() => AiPlanProvider({children: 'lessons'}))).props.value;
  assert.equal((await render()).subscriptionStatus, 'guest');
  assert.deepEqual(reads, [], 'guest startup must not contact the AI catalog or subscription service');
  owner = 'synthetic-A';
  await render();
  assert.deepEqual(reads, [], 'an account without AI permission cannot read quota or plans');
  permission = true;
  const a = await render();
  assert.equal(a.planId, 'plus');
  assert.equal(a.questionsUsed, 7);
  let rejectStale;
  nextCatalog = new Promise((_, reject) => {rejectStale = reject;});
  const oldRequest = a.refresh();
  await tick();
  owner = 'synthetic-B';
  let b = await render();
  assert.equal(b.questionsUsed, 0, 'A usage hidden while B loads');
  assert.equal(b.planId, 'free');
  owner = null;
  const guest = await render();
  const before = reads.length;
  a.applyUsageSnapshot({questionsUsed: 80, questionsReserved: 5});
  await a.refresh();
  await guest.refresh();
  rejectStale(new Error('synthetic delayed rejection'));
  await oldRequest;
  b = await render();
  assert.equal(b.error, null);
  assert.equal(b.questionsUsed, 0);
  assert.equal(b.subscriptionStatus, 'guest');
  assert.equal(reads.length, before, 'stale account and current guest callbacks make no requests');
  assert.equal(reconciliations, 0);
  rendererState.dispose();
}

function search(tree, pred) {
  if (tree == null) return null;
  if (pred(tree)) return tree;
  const children = Array.isArray(tree) ? tree : tree.props?.children;
  if (!children) return null;
  for (const child of [].concat(children)) {
    const match = search(child, pred);
    if (match) return match;
  }
  return null;
}

async function island() {
  const r = renderer();
  let owned = false;
  const panel = load('app/components/island3d/IslandEventPanel.tsx', requireMapped({
    react: r.hooks, 'react/jsx-runtime': runtime,
    'react-native': {StyleSheet: {create: x => x}, Pressable:'Pressable', Text:'Text', View:'View',
      Platform: {OS: 'ios'}},
    'expo-linear-gradient': {}, '@expo/vector-icons': {}, 'expo-haptics': {},
    '../../../features/commerce/staging': {STAGING_CHECKOUT_CLOSED:false},
    '../../_lib/islandDecorationCatalog': {},
    '../../context/EventsContext': {useNovaEvents: () => ({ready:true, activeEvent:{
      title:'Test season', freeTrack:[], premiumTrack:[], premiumTrackEnabled:true, premiumProductId:'pass',
    }, premiumPassOwned:owned, claimedFreeRewardIds:[], claimedPremiumRewardIds:[]})},
  })).default;
  let tree = await r.render(panel);
  assert.ok(search(tree, node => node === 'Event pass purchases and restores are unavailable'));
  assert.ok(!search(tree, node => node === 'Restore Pass'));
  owned = true;
  tree = await r.render(panel);
  assert.ok(search(tree, node => node === 'Premium pass active'));
  r.dispose();

}

// Run the checked-in Shop handlers with an in-memory Apple queue. Any grant,
 // charge or finish outside the supplied interfaces fails the test.
function shopHandler(name, env) {
  const file = ts.createSourceFile('shop.tsx', fs.readFileSync(path.join(root,'app/(tabs)/shop.tsx'),'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found;
  function visit(node) {
    if ((ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name?.getText(file) === name) {
      found = ts.isVariableDeclaration(node) ? node.initializer.getText(file) : node.getText(file);
    } else ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(found, name);
  const compiled = ts.transpileModule('const handler = ' + found, {compilerOptions:{
    module: ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022,
  }}).outputText;
  return vm.runInNewContext(compiled + '\nhandler', {...env});
}

async function shop() {
  const claims = [], finished = [], notices = [];
  const skus = ['nova_ai_basic_monthly', 'nova_ai_plus_monthly', 'nova_ai_pro_monthly', 'nova_ai_ultimate_monthly'];
  const purchases = [...skus,'coins_1000','event_nova_halloween_2026_premium','bundle_neon'].map(productId =>
    ({productId, transactionId: 'fixture-' + productId}));
  const env = {
    STAGING_CHECKOUT_CLOSED:false, isAuthenticated:true, supabaseUserId:'synthetic', restoringIapPurchases:false,
    supabase:{auth:{}}, verifyShopSession:async () => ({access_token:'fixture', user:{id:'synthetic'}}),
    storeSession:{current:{open:async () => true}}, isIapAvailable:async () => true,
    getStoreKit: () => ({
      getAvailablePurchases:async () => purchases,
      finishTransaction:async ({purchase}) => finished.push(purchase.productId),
    }),
    isNovaAiSubscriptionProductId: sku => skus.includes(sku),
    getPurchaseProductId:p => p.productId, getNovaAiPurchaseProductId:p => p.productId,
    getNovaAiPurchaseTransactionId:p => p.transactionId,
    iapPurchaseOwnerIdRef:{current:'synthetic'}, pendingIapProductIdRef:{current:null},
    aiSubscriptionCompletedIdsRef:{current:new Set()}, aiSubscriptionProcessingIdsRef:{current:new Set()},
    clearIapPurchasePendingState() {}, setRestoringIapPurchases() {},
    setUnverifiedOwner:id => notices.push(id), refreshAiPlan:async () => {},
    oneTimeIapEnabledRef:{current:false}, isOneTimeAppleProductId:() => false,
    Alert:{alert: (...args) => notices.push(args)}, ONE_TIME_PENDING_COPY:'Pending one-time verification',
    console:{log() {},warn() {},error() {}},
    verifyNovaAiSubscriptionOnServer:async ({purchase}) => {
      claims.push(purchase.productId);
      if (purchase.productId === 'nova_ai_pro_monthly') throw new Error('synthetic unavailable');
      return {ok:true, verified:true};
    },
  };
  env.processCompletedAiSubscriptionPurchase = shopHandler('processCompletedAiSubscriptionPurchase', env);
  const restore = shopHandler('restoreAvailableIapPurchases', env);
  assert.equal(await restore(false), 3);
  assert.deepEqual(claims, skus);
  assert.deepEqual(finished, skus.filter(sku => sku !== 'nova_ai_pro_monthly'));
  assert.ok(notices.includes('synthetic'));
  assert.match(notices.at(-1)[1], /Pending one-time/);
  const subscribe = shopHandler('buyAiSubscription', {
    ...env, STAGING_CHECKOUT_CLOSED:false, isAuthenticated:true,
    aiPrivacy:{granted:false, authorize:() => assert.fail('local choice must stop purchase')},
  });
  await subscribe({appleProductId:skus[0]});
  assert.equal(notices.at(-1)[0], 'Online tutoring is unavailable');
  const buy = shopHandler('moneyBuy', {
    ...env, isComingSoon: () => false, isComingLaterPlushie: () => false,
    isPhysicalMerchItem: () => false, ONE_TIME_UNAVAILABLE_COPY:'Unavailable',
    oneTimeIapEnabled:false,
  });
  for (const category of ['coin_pack','theme','cursor','companions','ask_memory','ask_personality','bundle']) {
    await buy({category});
    assert.equal(notices.at(-1)[0], 'One-time purchase unavailable');
  }
}

async function revokedAlertOnce() {
  const notices = [], finished = [];
  const env = {
    STAGING_CHECKOUT_CLOSED: false,
    supabaseUserId: 'synthetic',
    iapPurchaseOwnerIdRef: {current: 'synthetic'},
    oneTimeIapEnabledRef: {current: true},
    oneTimeProcessingIdsRef: {current: new Set()},
    oneTimeRefusedIdsRef: {current: new Set()},
    oneTimeRevokedAlertIdsRef: {current: new Set()},
    getPurchaseProductId: (purchase) => purchase.productId,
    getNovaAiPurchaseTransactionId: (purchase) => purchase.transactionId,
    isOneTimeAppleProductId: () => true,
    isConsumableOneTimeProduct: () => false,
    refreshCoins: async () => {},
    reload: async () => {},
    clearIapPurchasePendingState() {},
    rememberRevokedPurchaseAlert: async (_userId, id, current) => { current.add(id); },
    getStoreKit: () => ({
      finishTransaction: async ({purchase}) => finished.push(purchase.productId),
    }),
    Alert: {alert: (...args) => notices.push(args)},
    console: {warn() {}, log() {}},
    verifyOneTimeApplePurchaseOnServer: async () => {
      const error = new Error('Apple refunded this purchase, so it is not on your Nova account.');
      error.revoked = true;
      error.permanent = false;
      throw error;
    },
  };
  const handler = shopHandler('processCompletedOneTimePurchase', env);
  const purchase = {productId: 'theme_neon', transactionId: 'tx-refunded'};
  assert.equal(await handler(purchase, {restored: false}), false);
  assert.equal(notices.length, 1);
  assert.equal(notices[0][0], 'Purchase refunded');
  assert.equal(finished.length, 0);
  assert.equal(await handler(purchase, {restored: false}), false);
  assert.equal(notices.length, 1);
  assert.equal(finished.length, 0);
}

async function lifecycle() {
  let starts = 0, stops = 0, removes = 0;
  let allowConnection = false;
  const helper = load('features/commerce/storeKit.ts', () => ({
    async initConnection() {starts++; return allowConnection;},
    async endConnection() {stops++;},
  }));
  const first = helper.createStoreSession(() => {}, () => {removes++;});
  assert.equal(starts, 0);
  assert.equal(await first.open(), false);
  allowConnection = true;
  const second = helper.createStoreSession(() => {}, () => {removes++;});
  assert.deepEqual(await Promise.all([first.open(), second.open(), first.open()]), [true,true,true]);
  assert.equal(starts, 2);
  first.dispose(); await tick(); assert.equal(stops, 0);
  second.dispose(); await tick(); assert.equal(stops, 1);
  const missing = helper.createStoreSession(() => {throw Error('native listener unavailable');}, () => {removes++;});
  assert.equal(await missing.open(), false);
  assert.equal(starts, 2);
  assert.ok(removes >= 4);
}

(async () => {
  await privacyChoices();
  await plans();
  await island();
  await lifecycle();
  await shop();
  await revokedAlertOnce();
  console.log('PASS: guest plan boot, stale-account results, event pass closure and owned access, verified-only Shop restore and pending one-time items, store failure/retry and shared connection cleanup (synthetic).');
})().catch(error => { console.error(error); process.exitCode = 1; });
