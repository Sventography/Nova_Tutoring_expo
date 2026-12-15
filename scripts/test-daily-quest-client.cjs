'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const celebrations=[];
const hooks=[],effects=[],events=new Map(),storage=new Map();let cursor=0,dirty=false,value,refreshes=0,local=0,calls=[];
let currentOwner='A';let reply={status:'status',dateKey:'2026-12-02',coins_awarded:0,balance:37,quests:[{id:'complete_quiz',target:2,rewardCoins:20,progress:2,claimed:false},{id:'quiz_correct_10',target:10,rewardCoins:25,progress:0,claimed:false},{id:'quiz_score_80',target:1,rewardCoins:20,progress:0,claimed:false}],bonusClaimed:false,bonusRewardCoins:40};
const React={createContext:()=>({Provider:'Provider'}),useContext:()=>value,useRef(v){let i=cursor++;hooks[i]??={current:v};return hooks[i]},useState(v){let i=cursor++;hooks[i]??={value:typeof v==='function'?v():v};return [hooks[i].value,n=>{hooks[i].value=typeof n==='function'?n(hooks[i].value):n;dirty=true}]},useMemo(f){cursor++;return f()},useCallback(f){cursor++;return f},useEffect(f,deps){let i=cursor++;if(!hooks[i]||deps.some((x,k)=>!Object.is(x,hooks[i][k]))){hooks[i]=deps;effects.push(f)}}};
function loadSupport(file) {
  const out = {};
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('exports','require', compiled)(out, name => {
    if (name === '@react-native-async-storage/async-storage') return {default:{
      getItem: async k => storage.get(k) || null,
      setItem: async (k, v) => storage.set(k, v),
      removeItem: async k => storage.delete(k),
      getAllKeys: async () => [...storage.keys()],
      multiRemove: async keys => { for (const key of keys) storage.delete(key); },
    }};
    if (name.startsWith('./')) return loadSupport(require('node:path').join('app/_lib', name.slice(2) + '.ts'));
    throw Error('Unexpected support import ' + name);
  });
  return out;
}
const supportCache = new Map();
function support(spec) {
  const file = spec.includes('connectivity') ? 'app/_lib/connectivity.ts' : 'app/_lib/deviceCache.ts';
  if (!supportCache.has(file)) supportCache.set(file, loadSupport(file));
  return supportCache.get(file);
}
const exported={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/context/DailyQuestsContext.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{
 support,
 exports:exported,console:{warn(){}},setInterval:()=>1,clearInterval(){},Date,require(n){
 if(n==='react')return React;if(n==='react/jsx-runtime')return {jsx:(_t,p)=>p};
 if(n==='react-native')return {AppState:{addEventListener:()=>({remove(){}})},DeviceEventEmitter:{emit(){},addListener:(name,f)=>{events.set(name,[...(events.get(name)||[]),f]);return {remove(){}}}}};
 if(n==='@react-native-async-storage/async-storage')return {default:{getItem:async k=>storage.get(k)||null,setItem:async(k,v)=>storage.set(k,v)}};
 if(n==='./UserContext')return {useUser:()=>({supabaseUserId:currentOwner,session:currentOwner?{user:{id:currentOwner},access_token:'token-'+currentOwner}:null})};
 if(n==='./CoinsContext')return {useCoins:()=>({addCoins:async()=>{local++},refreshCoins:async()=>{refreshes++}})};
 if(n.includes('useLegendary'))return {useLegendaryCompanions:()=>({calculateCoinReward:n=>({totalCoins:n})})};
 if(n.includes('dailyQuestEvents'))return {DAILY_QUEST_PROGRESS_EVENT:'progress'};
 if(n.includes('coinCelebration'))return {celebrateQuest:(...args)=>celebrations.push(args)};
 if(n.includes('dailyQuestClient'))return {fetchDailyQuests:async(token,claim)=>{calls.push({token,claim});if(claim==='complete_quiz'){reply={...reply,status:'applied',coins_awarded:20,balance:57,quests:reply.quests.map(q=>q.id===claim?{...q,claimed:true}:q)}}return reply}, parseDailyQuestReply: value => value};
 if(n.includes('deviceCache') || n.includes('connectivity')) return support(n);
 throw Error('Unexpected '+n);
 }});
function render(){cursor=0;dirty=false;value=exported.DailyQuestsProvider({children:null}).value;while(effects.length)effects.shift()()}
async function settle(){for(let i=0;i<60;i++){await Promise.resolve();if(dirty)render()}}
(async()=>{render();await settle();assert.equal(value.quests[0].complete,true);const claimed = await value.claimQuest('complete_quiz');
assert.equal(typeof claimed === 'number' ? claimed : claimed.coins, 20);await settle();assert.equal(local,0);assert.equal(value.quests[0].claimed,true);assert.equal(reply.balance,57);assert.ok(refreshes>=2);
// Local storage never owns account claim state; server rehydrate restores it.
events.get('progress').forEach(f=>f({type:'quiz_completed'}));await settle();assert.equal(value.quests[0].claimed,true);
currentOwner='B';render();assert.equal(value.quests[0].claimed,false,'Account switch never displays old server claims before hydration');await settle();assert.equal(calls.at(-1).token,'token-B');
assert.deepEqual(celebrations,[['A','complete_quiz',reply]], 'Only the verified claim can celebrate. Status and hydration must stay silent.');
console.log('PASS signed-in Claim uses authenticated server, refreshes wallet, hydrates claimed state, and hides old account state.');})().catch(e=>{console.error(e);process.exitCode=1});
