'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const text = file => fs.readFileSync(path.join(root, file), 'utf8');
const compile = source => ts.transpileModule(source, {
  compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022}
}).outputText;
const backend = 'https://nove-tutoring-backend.onrender.com';
const owner = 'synthetic-a';
const selection = {owner, sku:'plush-fixture', size:'M'};
const address = {name:'Recipient', address1:'1 Example St', city:'Example City', state:'NY', zip:'10001', email:'ignored', phone:'ignored'};
const checkout = 'https://checkout.stripe.com/c/pay/synthetic-fixture';
const ready = {registered:true, checkout_enabled:true, stripe:true, supabase:true, webhook_secret:true, notifications:true};
const hold = '@nova/merchStartUntil.v1:' + owner;

function fixture({stage=false, origin=backend, store=new Map()}={}) {
  const calls = [], opened = [], responses = [];
  let session = {user:{id:owner},access_token:'synthetic-token'}, authError = null, trustedUser;
  const eligibility = {};
  vm.runInNewContext(compile(text('features/privacy/eligibility.ts')), {exports: eligibility});
  const mods = {
    '../privacy/eligibility': eligibility,
    '@react-native-async-storage/async-storage': {default:{
      getItem:async k => store.get(k) ?? null, setItem:async (k,v) => store.set(k,v), removeItem:async k => store.delete(k),
    }},
    'react-native-url-polyfill': {URL}, './staging': {STAGING_CHECKOUT_CLOSED:stage},
    '../../app/lib/supabase': {supabase:{auth:{getSession:async () => ({data:{session},error:authError}),
      getUser:async () => ({data:{user:trustedUser ?? session?.user},error:authError})}}},
  };
  const exports = {};
  const fetch = async (url,opts) => {
    calls.push({url,opts});
    assert.equal(opts.redirect,'error');
    assert.equal(opts.credentials,'omit');
    const next = responses.shift();
    if (!next) throw Error('unexpected network attempt');
    if (next instanceof Error) throw next;
    return typeof next === 'function' ? next() : next;
  };
  vm.runInNewContext(compile(text('features/commerce/merchCheckout.ts')), {
    exports, require:name => { assert.ok(mods[name],name); return mods[name]; },
    process:{env:{EXPO_PUBLIC_BACKEND_URL:origin}}, fetch, setTimeout, clearTimeout, AbortController,
  });
  return {calls, opened, store, responses, ...exports,
    setAuth:(s,e) => {session=s;authError=e;},
    setTrustedUser:user => {trustedUser=user;},
    open:() => exports.openMerchCheckout(selection,address,async url => {opened.push(url);}),
  };
}
function reply(data, status=200) {return {ok:status>=200 && status<300,json:async () => data};}
const sessionReply = () => reply({ok:true, orderId:'fixture-order', stripeSessionId:'fixture-session', checkoutUrl:checkout});
async function main() {
  for (const f of [fixture({stage:true}),fixture({origin:'http://unconfigured.invalid'}),
    fixture({origin:'https://user:secret@unconfigured.invalid'}),
    fixture({origin:'https://unconfigured.invalid/api'}),
    fixture({origin:'https://unconfigured.invalid?redirect=evil'})]) {
    await assert.rejects(f.checkMerchAvailability(owner), /unavailable/);
    await assert.rejects(f.open(), /unavailable/);
    assert.equal(f.calls.length,0);
  }
  for (const origin of ['https://isolated.example.invalid', 'http://127.0.0.1:4317']) {
    const isolated = fixture({origin});
    isolated.responses.push(reply({ok:true,app_checkout_enabled:true,configured:ready}), sessionReply());
    await isolated.checkMerchAvailability(owner);
    await isolated.open();
    assert.equal(isolated.calls[0].url, origin + '/api/merch/config');
    assert.equal(isolated.calls[1].url, origin + '/api/merch/checkout/start');
    assert.equal(isolated.opened[0], checkout);
  }
  const guest = fixture();
  guest.setAuth(null, null);
  await assert.rejects(guest.checkMerchAvailability(''), /Sign in/);
  guest.setAuth(null, Error('offline'));
  await assert.rejects(guest.open(), /Sign in/);
  assert.equal(guest.calls.length,0);
  const anonymous = fixture();
  anonymous.setAuth({user:{id:owner,is_anonymous:true},access_token:'fixture'}, null);
  await assert.rejects(anonymous.open(), /Sign in/);
  assert.equal(anonymous.calls.length, 0);
  for (const user of [{id:'synthetic-b'}, {id:owner,is_anonymous:true}]) {
    const wrongAccount = fixture();
    wrongAccount.setTrustedUser(user);
    await assert.rejects(wrongAccount.open(), /verify/);
    assert.equal(wrongAccount.calls.length, 0);
  }
  const f = fixture();
  for (const config of [{ok:true, app_checkout_enabled:false, configured:ready},
                         {ok:true, app_checkout_enabled:true, configured:{...ready,notifications:false}}]) {
    f.responses.push(reply(config));
    await assert.rejects(f.checkMerchAvailability(owner), /unavailable/);
  }
  f.responses.push(reply({ok:true,app_checkout_enabled:true,configured:ready}));
  await f.checkMerchAvailability(owner);
  assert.ok(f.calls.every(c => c.url === backend + '/api/merch/config' && !c.opts.headers));
  f.setAuth({user:{id:'synthetic-b'},access_token:'other'},null);
  await assert.rejects(f.open(), /Sign in/);
  assert.equal(f.calls.length,3);
  const success=fixture();
  success.responses.push(sessionReply());
  await success.open();
  assert.deepEqual(success.opened,[checkout]);
  assert.equal(success.store.size,0);
  const {url,opts}=success.calls[0];
  assert.equal(url,backend+'/api/merch/checkout/start');
  assert.equal(opts.headers.Authorization,'Bearer synthetic-token');
  assert.deepEqual(JSON.parse(opts.body), {sku:selection.sku,size:'M',shipping:{
    name:'Recipient',address1:'1 Example St',city:'Example City',state:'NY',postalCode:'10001',country:'US'
  }});
  const declined=fixture();
  declined.responses.push(reply({ok:false,code:'MERCH_CHECKOUT_DISABLED'},503));
  await assert.rejects(declined.open(),/unavailable/);
  assert.equal(declined.store.size,0);
  for (const response of [Error('interrupted'),reply({ok:true}),reply({ok:true,orderId:'fixture',stripeSessionId:'fixture',checkoutUrl:'https://unexpected.invalid/c/pay/x'})]) {
    const interrupted=fixture();
    interrupted.responses.push(response);
    await assert.rejects(interrupted.open(),/could not be confirmed/);
    assert.deepEqual([...interrupted.store.keys()],[hold]);
    assert.match(interrupted.store.get(hold), /^\d+$/);
    const restart=fixture({store:interrupted.store});
    await assert.rejects(restart.open(), /could not be confirmed/);
    assert.equal(restart.calls.length,0);
    assert.equal(interrupted.opened.length,0);
  }
  const concurrent=fixture();
  let finish;
  concurrent.responses.push(() => new Promise(resolve => {finish=resolve;}));
  const starting=concurrent.open();
  await assert.rejects(concurrent.open(), /unavailable/);
  while (!finish) await new Promise(resolve => setImmediate(resolve));
  concurrent.setAuth(null, null);
  finish(sessionReply());
  await assert.rejects(starting, /could not be confirmed/);
  assert.equal(concurrent.calls.length,1);
  assert.equal(concurrent.opened.length,0);

  // Exercise the Shop's actual coin handler with intentionally absent mutation
  // APIs; reaching any debit, order, or address collector fails the fixture.
  const shop=text('app/(tabs)/shop.tsx');
  const tree=ts.createSourceFile('shop.tsx',shop,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  function fn(name) {
    let found;
    function visit(n) { if (ts.isFunctionDeclaration(n) && n.name?.text === name) found=n.getText(tree); else ts.forEachChild(n,visit); }
    visit(tree); assert.ok(found,name); return compile('const handler = '+found)+'\nhandler';
  }
  for (const id of [null,owner]) {
    const notices=[];
    const env={redeeming:{current:false},STAGING_CHECKOUT_CLOSED:false,supabaseUserId:id, isRetiredNeonBundle:()=>false,
      isComingLaterPlushie:()=>false,
      isPhysicalMerchItem:i => i.category==='clothing',PHYSICAL_CHECKOUT_MESSAGE:'Physical merchandise',track(){},
      alertMerch:(...args) => notices.push(args)};
    const buy=vm.runInNewContext(fn('buyWithCoins'),env);
    await buy({id:'shirt-fixture',category:'clothing',priceCoins:100});
    assert.equal(notices[0][0],'Physical merchandise');
    const sheet=[];
    Object.assign(env,{isComingSoon:()=>false,isComingLaterPlushie:()=>false,requestingMerch:{current:false},pendingMerch:null,
      merchOwner:id,merchOwnerRef:{current:id},sizeCtl:{get:()=>null},sizesForShopItem:()=>[],
      characterChoices:()=>[],characterSku:(item)=>item.id,merchCheckoutEnabled:null,setMerchCheckoutEnabled(){},
      MERCH_CHECKOUT_UNAVAILABLE:'Physical merchandise checkout is currently unavailable.',
      checkMerchAvailability:async () => {throw Error('closed');},setPendingMerch:item=>sheet.push(item)});
    await vm.runInNewContext(fn('moneyBuy'),{...env})({id:'shirt-fixture',category:'clothing'});
    assert.equal(sheet.length,0);
  }
  assert.doesNotMatch(shop,/startCoinCheckout|notifyCoinOrder|shop_return_deeplink|status:\s*"paid"/);
  for (const file of ['checkout','buyWithUSD','coinCheckout','coin-order']) {
    assert.doesNotMatch(text('app/utils/'+file+'.ts'),/\bfetch\(|Linking\.openURL/);
  }
  console.log('PASS physical merchandise: server gate, session isolation, catalog request, Stripe handoff, ambiguous restart, duplicate and physical coin guards.');
}
main().catch(error => {console.error(error);process.exitCode=1;});
