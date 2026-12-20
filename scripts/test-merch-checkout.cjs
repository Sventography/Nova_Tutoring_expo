'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const text = file => fs.readFileSync(path.join(root, file), 'utf8');
const compile = (source, jsx = false) => ts.transpileModule(source, {
  fileName: jsx ? 'shop.tsx' : 'module.ts',
  compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.React}
}).outputText;
const variants = {}, sizes = {};
vm.runInNewContext(compile(text('features/commerce/merchVariants.ts')), {exports:variants});
vm.runInNewContext(compile(text('app/constants/sizes.ts')), {exports:sizes});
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
    './merchVariants': variants,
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
    open:(selected=selection) => exports.openMerchCheckout(selected,address,async url => {opened.push(url);}),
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
  const navy = {owner, sku:'hoodie_nova_navy', size:'M'};
  const configured = {ok:true,app_checkout_enabled:true,configured:ready};
  const approved = cents => reply({...configured,variant_available:true,unit_price_cents:cents});
  const priced = (sku,size,cents) => reply({ok:true,orderId:'123',stripeSessionId:'456',checkoutUrl:checkout,
    sku,size:size??null,currency:'usd',merchandiseSubtotalCents:cents,
    rewardDiscountCents:100,merchandiseCashDueCents:cents-100});
  const preview = fixture();
  assert.equal(await preview.merchVariantAvailable({sku:'plushie_star'}),false);
  await assert.rejects(preview.open({owner,sku:'plushie_star'}),/unavailable/);
  assert.equal(preview.calls.length,0);
  preview.responses.push(approved(5500),approved(5900),reply({...configured,configured:{...ready,notifications:false}}));
  assert.equal(await preview.merchVariantAvailable({sku:'pillow_nova_10',catalogCents:5500}),true);
  assert.equal(await preview.merchVariantAvailable({sku:'pillow_nova_10',catalogCents:5500}),false);
  assert.equal(await preview.merchAppCheckoutEnabled(),false);
  const priceCheck = fixture();
  priceCheck.responses.push(approved(3998), approved(3999), priced('lantern_keychain',null,4999));
  const lantern = {owner,sku:'lantern_keychain',catalogCents:3999};
  await assert.rejects(priceCheck.checkMerchAvailability(owner,lantern),/price could not be verified/);
  await assert.rejects(priceCheck.open(lantern),/could not be confirmed/);
  assert.equal(priceCheck.opened.length,0);
  assert.ok(priceCheck.store.has(hold));
  const denied = fixture();
  for (const flag of [false, undefined, 1, 'true']) {
    denied.responses.push(reply({...configured,variant_available:flag}));
    await assert.rejects(denied.checkMerchAvailability(owner, navy), /option is currently unavailable/);
  }
  denied.responses.push(approved(), reply({...configured, variant_available:false}));
  await denied.checkMerchAvailability(owner, navy);
  await assert.rejects(denied.open(navy), /option is currently unavailable/);
  assert.equal(denied.store.size,0);
  assert.ok(denied.calls.every(call => !call.opts.method && !call.opts.headers));

  for (const code of ['MERCH_VARIANT_INVALID','MERCH_VARIANT_UNAVAILABLE']) {
    const invalid = fixture();
    invalid.responses.push(approved(),reply({ok:false,code},409));
    await assert.rejects(invalid.open(navy), /option is currently unavailable/);
    assert.equal(invalid.store.size,0);
    assert.equal(invalid.opened.length,0);
  }
  for (const echo of [{sku:'hoodie_nova',size:'M'},{sku:navy.sku,size:'L'},{}]) {
    const mismatch = fixture();
    mismatch.responses.push(approved(),reply({ok:true,orderId:'123',stripeSessionId:'456',checkoutUrl:checkout,...echo}));
    await assert.rejects(mismatch.open(navy), /could not be confirmed/);
    assert.ok(mismatch.store.has(hold));
    assert.equal(mismatch.opened.length,0);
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
    visit(tree); assert.ok(found,name); return compile('const handler = '+found,true)+'\nhandler';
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
  // The actual Shop handler, read-only configuration request and hosted
  // checkout payload must agree on every one of the new fulfillment rows.
  const catalogExports = {};
  vm.runInNewContext(compile(text('app/_lib/catalog.ts')), {exports:catalogExports});
  const summary = vm.runInNewContext(fn('merchandiseSummary'), {
    catalog:catalogExports.catalog, variantsFor:variants.variantsFor,
  });
  assert.equal(summary({sku:'pillow_lunis_16'}),'Lunis Pillow · 16 inch');
  // Run the real card and detail selector, with inert elements in place of
  // native views. Neither type of preview should expose a plushie purchase.
  const plushies = {};
  vm.runInNewContext(compile(text('app/_lib/comingLaterPlushie.ts')), {exports:plushies});
  const sizeMap = {current:{}};
  const spinFor = vm.runInNewContext(fn('spinFor'), {
    ...variants, ...plushies, isPhysicalMerchItem:()=>true, isComingSoon:()=>false,
    merchCheckoutEnabled:true, characterChoices:()=>[], sizesForShopItem:it=>sizes.getSizesFor(it.id),
    selectedPillowLabel:()=>'', pillowSizeRows:()=>[], sizeMap,
    sizeCtl:{get:k=>sizeMap.current[k],set:(k,v)=>{sizeMap.current[k]=v;}},
    Haptics:{selectionAsync:async()=>{}}, tokens:{}, View:'View', Text:'Text',
    SizeSelector:'SizeSelector', PhysicalOrderButton:'PhysicalOrderButton',
    React:{createElement:(type,props)=>({type,props})},
  });
  const previews = catalogExports.catalog.filter(plushies.isComingLaterPlushie);
  assert.equal(previews.length,7);
  for (const product of previews) for (const detail of [true,false]) {
    const spin = spinFor(product,detail);
    assert.equal(spin.sku,product.id);
    assert.equal(spin.checkout,null);
    assert.equal(spin.sizePicker,null);
  }
  const template = JSON.parse(text('supabase/seeds/merch_color_variants.template.json'));
  const choices = new Set();
  const collect = [], notices = [];
  const server = fixture();
  const phone = {};
  vm.runInNewContext(compile(text('app/constants/phoneModels.ts')), {exports:phone});
  const purchase = vm.runInNewContext(fn('moneyBuy'), {
    STAGING_CHECKOUT_CLOSED:false,isComingLaterPlushie:()=>false,isComingSoon:()=>false,
    isPhysicalMerchItem:()=>true, requestingMerch:{current:false},pendingMerch:null,
    merchOwner:owner, merchOwnerRef:{current:owner}, merchCheckoutEnabled:true, sizeCtl:{get:()=>undefined},
    sizesForShopItem:it=>sizes.getSizesFor(it.id), characterChoices:vm.runInNewContext(fn('characterChoices')),
    characterSku:vm.runInNewContext(fn('characterSku')), isPhoneModel:phone.isPhoneModel,variantsFor:variants.variantsFor,
    checkMerchAvailability:server.checkMerchAvailability, setPendingMerch:it=>collect.push(it),
    MERCH_CHECKOUT_UNAVAILABLE:server.MERCH_CHECKOUT_UNAVAILABLE, alertMerch:(...a)=>notices.push(a)
  });
  for (const id of ['hoodie_nova','tee_nova_glow','hat','beanie_nova','sweat_bottoms','keychain_nova']) {
    const family = variants.variantsFor(id);
    assert.equal(family[0].sku,id);
    assert.equal(variants.isNewMerchVariant(id),false);
    for (const option of family.slice(1)) {
      const sku = option.sku;
      const product = catalogExports.catalog.find(item => item.id === id);
      spinFor(product).onSelect(sku);
      assert.equal(spinFor(product,true).sku,sku);
      spinFor(product,true).onSelect('unrelated_design');
      assert.equal(spinFor(product).sku,sku);
      assert.ok(variants.isNewMerchVariant(sku));
      assert.equal(variants.variantsFor(sku),family);
      for (const size of (id === 'keychain_nova' ? [undefined] : sizes.getSizesFor(id))) {
        const row = (size ? template.variants : template.manual_keychains)
          .find(r => r.sku===sku && r.option===size);
        assert.ok(row,sku + '/' + size);
        assert.equal(option.label, row.color ?? row.design);
        choices.add(sku + '/' + size);
        sizeMap.current[id] = size === 'One size' ? undefined : size;
        const button = spinFor(product,true).checkout;
        assert.equal(button.props.sku,sku);
        assert.equal(button.props.size,size);
        assert.equal(button.props.choiceLabel,option.label);
        const cents = Math.round(product.priceUSD * 100);
        assert.equal(button.props.price,product.priceUSD);
        server.responses.push(approved(cents),approved(cents),priced(sku,size,cents));
        const query = '?sku=' + encodeURIComponent(sku) + (size ? '&size=' + encodeURIComponent(size) : '');
        await purchase(product,{size:size==='One size'?undefined:size,variant:sku});
        assert.equal(server.calls.at(-1).url,backend+'/api/merch/config'+query);
        const order = collect.pop();
        assert.equal(order.sku,sku);
        assert.equal(order.size,size);
        assert.equal(order.owner,owner);
        assert.equal(summary(order),[product.title, option.label, size].filter(Boolean).join(' · '));
        await server.open(order);
        assert.equal(server.calls.at(-2).url,backend+'/api/merch/config'+query);
        const body = JSON.parse(server.calls.at(-1).opts.body);
        assert.equal(body.sku,sku);
        assert.equal(body.size,size);
        assert.deepEqual(Object.keys(body).sort(), size ? ['shipping','size','sku'] : ['shipping','sku']);
      }
    }
  }
  assert.equal(choices.size,58);
  assert.equal(choices.size,template.variants.length+template.manual_keychains.length);
  assert.equal(server.opened.length,choices.size);
  assert.equal(notices.length,0);
  await purchase({id:'hoodie_nova'},{size:'M',variant:'keychain_logo'});
  await purchase({id:'hoodie_nova'},{size:'M',variant:'hoodie_nova_fake'});
  assert.equal(notices.length,2);
  server.responses.push(approved(12000));
  await purchase({id:'hoodie_nova',priceUSD:120},{size:'M',variant:navy.sku,stillSelected:()=>false});
  assert.equal(collect.length,0);
  console.log('PASS 58 new selections through Shop, readiness and exact-matching Stripe handoff, including mismatch rejection.');
  const original = JSON.parse(text('supabase/seeds/merch_printful_variants.template.json'));
  const phones = phone.PHONE_MODELS.flatMap(group=>Array.from(group.models));
  assert.deepEqual(Array.from(phones).sort(), original.variants.filter(r=>r.sku==='phone_case').map(r=>r.option).sort());
  const expectedPrices = {tee_nova_glow:8000, hoodie_nova:12000, beanie_nova:4500, pajamas:9000,
    pajama_bottoms:5000,sweat_bottoms:7000,hat:6000,keychain_nova:3000,lantern_keychain:3999,
    stationery_set:4800,phone_case:4000};
  let baseline = 0;
  async function verify(product, meta, sku, size, cents) {
    server.responses.push(approved(cents),approved(cents),priced(sku,size,cents));
    await purchase(product,meta);
    const offer = collect.pop();
    assert.equal(offer.catalogCents,cents);
    assert.equal(offer.sku,sku);
    assert.equal(offer.size,size);
    await server.open(offer);
    const body=JSON.parse(server.calls.at(-1).opts.body);
    assert.equal(body.sku,sku);
    assert.equal(body.size,size);
    assert.ok(!('catalogCents' in body));
    baseline++;
  }
  for (const product of catalogExports.catalog.filter(p=>['tangibles','clothing'].includes(p.category))) {
    const sku=product.id;
    if (sku==='pillow_character') {
      for (const character of ['Nova','Lunis']) for (const inches of [10,16,22]) {
        await verify(product,{character,size:inches+' inch'},'pillow_'+character.toLowerCase()+'_'+inches,
          undefined,{10:5500,16:5900,22:6900}[inches]);
      }
      continue;
    }
    const cents=expectedPrices[sku];
    assert.equal(Math.round(product.priceUSD*100),cents);
    const options=sku==='phone_case'?phones:sizes.getSizesFor(sku);
    if (['tee_nova_glow','hoodie_nova'].includes(sku)) assert.equal(options.at(-1),'3XL');
    for (const size of options.length?options:[undefined]) {
      if (!sku.includes('keychain')) {
        assert.ok(original.variants.some(row=>row.sku===sku && row.option===(size||'')),sku+'/'+size);
      }
      await verify(product,{size},sku,size,cents);
    }
  }
  assert.equal(server.opened.length,baseline+choices.size);
  console.log('PASS',baseline,'base selections including',phones.length,'phones and 6 sized pillows. Verified local prices and exact SKUs.');
  assert.doesNotMatch(shop,/startCoinCheckout|notifyCoinOrder|shop_return_deeplink|status:\s*"paid"/);
  for (const file of ['checkout','buyWithUSD','coinCheckout','coin-order']) {
    assert.doesNotMatch(text('app/utils/'+file+'.ts'),/\bfetch\(|Linking\.openURL/);
  }
  console.log('PASS physical merchandise: server gate, session isolation, catalog request, Stripe handoff, ambiguous restart, duplicate and physical coin guards.');
}
main().catch(error => {console.error(error);process.exitCode=1;});
