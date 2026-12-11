'use strict';
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),vm=require('node:vm'),assert=require('node:assert/strict');
function moduleLoader() {
  const cache=new Map();
  function load(file) {
    file=path.resolve(file); if(cache.has(file))return cache.get(file);
    const out={};cache.set(file,out);
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
      {exports:out,Date,require:name=>load(path.resolve(path.dirname(file),name+'.ts'))});return out;
  }
  return load;
}
async function run() {
  const values=new Map([['@nova/coins:guest:v4','37']]),meta='@nova/coins:guest:v4:meta:v2';let failure;
  const io={getItem:async k=>values.get(k)??null,setItem:async(k,v)=>{
    if(k===meta&&failure==='before')throw Error('interrupted'); values.set(k,v);
    if(k===meta&&failure==='after')throw Error('lost acknowledgment');
    if(k==='@nova/coins:guest:v4'&&failure==='mirror')throw Error('mirror unavailable');
  }};
  const make=()=>moduleLoader()('features/rewards/guestDailyLogin.ts').awardGuestDailyLogin;
  let award=make();
  failure='before';await assert.rejects(award(io,'2026-12-10',()=>true),/interrupted/);
  failure='after';await assert.rejects(award(io,'2026-12-10',()=>true),/lost acknowledgment/);
  assert.equal(JSON.parse(values.get(meta)).value,42);
  failure='mirror';award=make();assert.equal((await award(io,'2026-12-10',()=>true)).coinsAwarded,0);
  assert.equal(JSON.parse(values.get(meta)).value,42);
  failure=undefined;
  const concurrent=await Promise.all(Array.from({length:8},()=>award(io,'2026-12-11',()=>true)));
  assert.equal(concurrent.filter(r=>r.coinsAwarded===5).length,1);
  for(let day=12;day<=16;day++)await award(io,'2026-12-'+day,()=>true);
  assert.equal(JSON.parse(values.get(meta)).value,87,'seventh check-in pays 20 once');
  assert.equal((await make()(io,'2026-12-16',()=>true)).coinsAwarded,0);
  assert.equal((await make()(io,'2026-12-15',()=>true)).coinsAwarded,0,'clock rollback cannot replay an earlier day');
  await assert.rejects(award(io,'2026-12-17',()=>false),/session changed/);
  values.delete(meta);values.set('@nova/coins:guest:v4','90');
  values.set('@nova/dailyLoginReward.v1:guest',JSON.stringify({lastAwardDate:'2026-12-16',count:6}));
  assert.equal((await award(io,'2026-12-16',()=>true)).coinsAwarded,0,'legacy marker does not repay');
  assert.equal((await award(io,'2026-12-17',()=>true)).coinsAwarded,20,'legacy count preserved');
  assert.equal(JSON.parse(values.get(meta)).value,110);
  values.set('@nova/guest.reset.guard.v2',String(Date.now()+8000));
  await assert.rejects(award(io,'2026-12-18',()=>true),/resetting/);
  assert.equal(JSON.parse(values.get(meta)).value,110);
  console.log('PASS guest daily login: interrupted write, lost acknowledgment, restart, eight concurrent calls, mirror failure, 7th-day bonus, legacy migration, rollback day and owner guard');
}
run().catch(error=>{console.error(error);process.exitCode=1});
