'use strict';
// Mount the real Ask screen. All accounts, storage, AI transports and audio are fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const {create, act} = require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '..');
const timers = new Map(); let timerId = 0;
const later = (fn, ms) => { timers.set(++timerId, {fn, ms}); return timerId; };
const clear = id => timers.delete(id);
function expire(ms) { for (const [id, t] of [...timers]) if (t.ms === ms) { timers.delete(id); t.fn(); } }
function pending() { let resolve; const promise = new Promise(done => resolve = done); return {promise, resolve}; }
const requests = [];
const receiptReads = [];
const receipts = new Map();
const disk = new Map();
let consentProbes = 0;
let online = true, recordingCount = 0, confirmCount = 0;
let consent = async () => 'ok';
let refresh = async () => {};
let owner = 'A';
let fixtureReply = async url => url.endsWith('/transcribe')
  ? {ok:true, transcript:'What causes rain?'} : {answer:'Water condenses.', memory_saved:true};
const privacy = {checked:true, eligible:true, granted:true, failure:'', confirm:() => {confirmCount++;return consent();}, change:async()=>{}};
const subscriptions = new Set();
const storage = {getItem:async key=>disk.get(key)??null,removeItem:async key=>{disk.delete(key);},setItem:async(key,value)=>{disk.set(key,value);},getAllKeys:async()=>[...disk.keys()]};
const speech = {loadSpokenReplies:async()=>false, saveSpokenReplies:async()=>{}, stopSpeaking:()=>{},
  speakAnswer:()=>{}, MAX_VOICE_MS:60000, requestMicrophoneAccess:async()=> 'granted',
  beginRecording:async()=>{recordingCount++;return {};}, discardRecording:async()=>{},
  finishRecording:async()=>({blob:new Blob(['fixture']),name:'fixture.wav',type:'audio/wav'})};
const rn = {StyleSheet:{create:x=>x}, Platform:{OS:'ios'},
  Keyboard:{addListener:()=>({remove(){}}),dismiss(){}},
  Animated:{Value:class {interpolate(){return 0;}}, timing:()=>({}), sequence:()=>({}),stagger:()=>({}),loop:()=>({start(){},stop(){}}),Text:'Text',View:'View'}};
for(const type of ['View','Text','TextInput','Pressable','KeyboardAvoidingView','FlatList','TouchableWithoutFeedback','ScrollView','Modal','ActivityIndicator']) rn[type]=type;
const modules = new Map();
function local(relative) {
  const file=path.join(root,relative);
  if(modules.has(file))return modules.get(file);
  const sourceFile = relative === 'app/(tabs)/ask.tsx' && process.env.NOVA_ASK_SCREEN_SOURCE || file;
  const code=ts.transpileModule(fs.readFileSync(sourceFile,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const mod={exports:{}}; modules.set(file,mod.exports);
  new Function('require','module','exports','fetch','setTimeout','clearTimeout',code)(mockRequire,mod,mod.exports,async(url,options)=>{
    const turnMatch = /\/turns\/([^?]+)\?stage=(.+)$/.exec(url);
    const owner = options.headers.Authorization;
    if (turnMatch) {
      receiptReads.push({url,options});
      const [,turn,stage] = turnMatch;
      const receipt=receipts.get(owner+stage+turn);
      const data=receipt?.state==='complete' ? receipt.body : {ok:false,code:receipt?'ASK_TURN_PENDING':'ASK_TURN_NEW',error:'The original request is pending.'};
      const body={...data,ask_replay:{version:1,turn_id:turn,state:receipt?.state??'new',replayed:true}};
      return {ok:true,status:receipt?.state==='processing'?202:200,text:async()=>JSON.stringify(body)};
    }
    requests.push({url,options});
    const turn=options.headers['X-Nova-Ask-Turn'];
    const stage=url.endsWith('/transcribe')?'transcribe':'ask';
    const receiptKey=owner+stage+turn;
    if(turn)receipts.set(receiptKey,{state:'processing'});
    const result=await fixtureReply(url,options);
    if(turn)receipts.set(receiptKey,{state:'complete',body:result});
    const body={...result,...(turn?{ask_replay:{version:1,turn_id:turn,state:'complete',replayed:false}}:{})};
    return {ok:result.ok!==false,status:result.status||200,text:async()=>JSON.stringify(body),json:async()=>body};
  },later,clear);
  modules.set(file,mod.exports);return mod.exports;
}
function mockRequire(name) {
  if(name==='react-native-get-random-values')return {};
  if(name.endsWith('/askReplayClient'))return local('app/_lib/askReplayClient.ts');
  if(name.endsWith('/deviceCache'))return local('app/_lib/deviceCache.ts');
  if(name.endsWith('/withStorageLock'))return local('features/storage/withStorageLock.ts');
  if(name==='react')return React;
  if(name==='react/jsx-runtime')return require(name);
  if(name==='react-native')return rn;
  if(name==='expo-router')return {useRouter:()=>({push(){},setParams(){}}),useLocalSearchParams:()=>({})};
  if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({top:0,bottom:0})};
  if(name==='expo-linear-gradient')return {LinearGradient:'View'};
  if(name==='@expo/vector-icons')return {Ionicons:'Icon'};
  if(name==='@react-native-async-storage/async-storage')return storage;
  if(name.endsWith('/UserContext'))return {useUser:()=>({ready:true,session:owner?{user:{id:owner},access_token:'fixture-'+owner}:null,askPersonality:'encouraging'})};
  if(name.endsWith('/AiPlanContext'))return {useAiPlan:()=>({privacy,isGuest:!owner,plan:{id:'free'},questionsRemaining:10,questionsUsed:0,questionsReserved:0,monthlyQuestionLimit:10,refresh:()=>refresh(),applyUsageSnapshot(){}})};
  if(name.endsWith('/ThemeContext'))return {useTheme:()=>({tokens:{text:'#fff',gradient:['#000','#111']}})};
  if(name.endsWith('/PurchasesContext'))return {usePurchases:()=>({purchasesReady:true,isAskPersonalityOwned:()=>false})};
  if(name.endsWith('/CoinsContext'))return {useCoins:()=>({refreshCoins:async()=>{}})};
  if(name.endsWith('/IslandDecorationContext'))return {useIslandDecorations:()=>({refreshArchiveOwnership:async()=>{}})};
  if(name.endsWith('/AchievementsContext'))return {useAchievements:()=>({})};
  if(name.endsWith('/IslandContext'))return {useIsland:()=>({addIslandXp:async()=>{}})};
  if(name.endsWith('/useServerAskAchievements'))return {useServerAskAchievements:()=>({serverBacked:true,refreshEligibility:async()=>({achievementIds:[]})})};
  if(name.endsWith('/discoveryModel'))return {discoveryForId:()=>null};
  if(name.endsWith('/archiveConversation'))return {resolveArchiveReply:async()=>null,isLegacyArchiveQuestion:()=>false};
  if(name.endsWith('/askRequest'))return local('app/_lib/askRequest.ts');
  if(name.endsWith('/askExperience'))return local('app/_lib/askExperience.ts');
  if(name.endsWith('/voiceTurn'))return local('app/_lib/voiceTurn.ts');
  if(name.endsWith('/askPrivacy'))return {readAskPreference:async()=>{consentProbes++;return true;},askConsentCard:()=>({kind:'hidden'}),ASK_DISCLOSURE:'ask-openai-v1',ASK_CONSENT_OFF:'Consent is off',ASK_PRIVACY_UNAVAILABLE:'Privacy unavailable',ASK_ACCOUNT_REQUIRED:'Account required'};
  if(name.endsWith('/askTranscript'))return {loadAskTranscript:async()=>[],saveAskTranscript:async()=>{}};
  if(name.endsWith('/askVoice'))return speech;
  if(name.endsWith('/connectivity'))return {isOnline:()=>online,noteTransportSuccess:()=>{online=true;for(const fn of subscriptions)fn(true);},subscribeConnectivity:fn=>{subscriptions.add(fn);return()=>subscriptions.delete(fn);}};
  if(name.endsWith('/utils/ask'))return {BACKEND_URL:'https://fixture.invalid'};
  if(name.endsWith('/companionActivity'))return {emitCompanionActivity(){},emitCompanionStudyContext(){}};
  if(name.endsWith('/activityStore'))return {recordPractice:async()=>{}};
  return {};
}
let screen;
const flush = () => act(async()=>{for(let i=0;i<15;i++)await Promise.resolve();});
const input=()=>screen.root.findByType('TextInput');
const button=label=>screen.root.findAllByType('Pressable').find(x=>x.props.accessibilityLabel===label);
const messages=()=>screen.root.findByType('FlatList').props.data;
const text=()=>screen.root.findAllByType('Text').map(x=>x.props.children).flat(Infinity).join(' ');
async function mount(){await act(async()=>{screen=create(React.createElement(local('app/(tabs)/ask.tsx').default));});await flush();}
async function type(value){await act(async()=>input().props.onChangeText(value));}
async function press(label){await act(async()=>{button(label).props.onPress();});await flush();}
async function voice(){await press('Ask by voice');await press('Stop and send voice question');}
async function unmount(){await act(async()=>screen.unmount());timers.clear();}
async function main(){
 await mount();
 privacy.granted=false; await type('A private question'); await press('Send message');
 assert.equal(requests.length,0,'consent off sends no AI payload'); assert.equal(input().props.value,'A private question');
 privacy.granted=true; online=false; await press('Send message');assert.equal(requests.length,0,'offline sends nothing');
 // Native offline status has no browser online event. The explicit probe
 // must restore connectivity without replaying the private draft.
 await act(async()=>{for(const fn of subscriptions)fn(false);});await flush();
 await press('Check Ask connection');assert.equal(consentProbes,1);assert.equal(online,true);assert.equal(requests.length,0);
 const reply=pending();fixtureReply=()=>reply.promise;
 const send=button('Send message').props.onPress;
 await act(async()=>{send();send();send();});await flush();
 assert.equal(requests.length,1,'rapid typed taps produce one POST');
 assert.equal(input().props.editable,false);assert.match(text(),/Waiting for Nova/);
 await act(async()=>expire(8000));assert.match(text(),/Still waiting/);
 refresh=()=>new Promise(()=>{});
 await act(async()=>reply.resolve({answer:'Fixture answer.'}));await flush();
 assert.equal(messages().filter(m=>m.text==='Fixture answer.').length,1);
 assert.equal(input().props.editable,true,'plan refresh cannot keep the answer spinner locked');
 console.log('PASS: answer and composer recover before a stalled usage refresh completes.');
 refresh=async()=>{};
 await type('Restore me');const lateTimeout=pending();fixtureReply=()=>lateTimeout.promise;await press('Send message');
 const timed=requests.at(-1);await act(async()=>expire(45000));await flush();
 assert.equal(timed.options.signal.aborted,true);assert.equal(input().props.value,'Restore me');assert.equal(input().props.editable,true);
 assert.match(text(),/check the original request/);const count=requests.length;
 for(const fn of subscriptions)fn(true);await flush();assert.equal(requests.length,count,'reconnect does not resend');
 await unmount();await mount();assert.equal(input().props.value,'Restore me','a restarted Ask screen restores the original pending question');
 fixtureReply=async()=>({answer:'Recovered once.'});await press('Send message');assert.equal(requests.length,count,'a timed-out original must only be checked, never posted again');
 await act(async()=>lateTimeout.resolve({answer:'Recovered original answer'}));await flush();
 await press('Send message');assert.equal(requests.length,count,'completed result recovered with GET only');
 assert.ok(messages().some(m=>m.text==='Recovered original answer'));
 assert.equal(messages().filter(m=>m.text==='Restore me').length,1,'only the successful retry remains as a user bubble');
 await act(async()=>lateTimeout.resolve({answer:'Ignore this late answer'}));await flush();
 assert.equal(messages().some(m=>m.text==='Ignore this late answer'),false,'late timed-out results cannot alter a recovered conversation');
 await unmount();await mount();
 let slowConsent=pending();consent=()=>slowConsent.promise;
 const mic=button('Ask by voice').props.onPress;
 await act(async()=>{mic();mic();mic();});await flush();const initial=recordingCount;
 await act(async()=>slowConsent.resolve('ok'));await flush();assert.equal(recordingCount,initial+1,'mic initialization runs once');
 fixtureReply=async()=>({ok:false,error:'transcription failed'});consent=async()=> 'ok';await press('Stop and send voice question');
 assert.ok(button('Retry recording'));
 slowConsent=pending();consent=()=>slowConsent.promise;
 const retry=button('Retry recording').props.onPress;const start=requests.length;
 await act(async()=>{retry();retry();retry();});await flush();
 await act(async()=>slowConsent.resolve('ok'));await flush();
 assert.equal(requests.length,start,'terminal transcription failure is replayed without another transcription POST');
 // Permission changes after transcription: never invoke the tutoring endpoint.
 consent=async()=> 'ok';
 fixtureReply=async url=>{if(url.endsWith('/transcribe')){consent=async()=> 'consent';return {transcript:'Keep this private'};}assert.fail('tutoring after withdrawn consent');};
 await voice();assert.equal(input().props.value,'Keep this private');
 assert.equal(requests.at(-1).url.endsWith('/transcribe'),true);
 await unmount();consent=async()=> 'ok';await mount();
 // Account change while a response is pending: abort it and ignore its late reply.
 const late=pending();fixtureReply=()=>late.promise;await type('Only A');await press('Send message');const old=requests.at(-1);
 owner='B';await act(async()=>screen.update(React.createElement(local('app/(tabs)/ask.tsx').default)));await flush();
 assert.equal(old.options.signal.aborted,true);await act(async()=>late.resolve({answer:'A secret'}));await flush();
 assert.equal(messages().some(m=>m.text==='A secret'||m.text==='Only A'),false);assert.equal(input().props.value,'');
 await unmount();
 // Consent checks time out without sending the question.
 owner='A';await mount();consent=()=>new Promise(()=>{});await type('No consent response');const zero=requests.length;
 await press('Send message');await act(async()=>expire(10000));await flush();assert.equal(requests.length,zero);assert.equal(input().props.editable,true);
 await unmount();
 console.log('PASS: real Ask consent, offline, waiting, timeout, explicit recovery, repeat taps, voice recheck and account isolation.');
}
async function reproduceRetry() {
  await mount();fixtureReply=async()=>({ok:false,error:'fixture failure'});await voice();
  const held=pending();consent=()=>held.promise;
  const retry=button('Retry recording').props.onPress;const count=requests.length;
  await act(async()=>{retry();retry();retry();});await flush();
  await act(async()=>held.resolve('ok'));await flush();
  console.log('Three rapid Retry taps produced',requests.length-count,'additional transcription POST(s).');
  await unmount();assert.equal(requests.length-count,0);
}
async function latency() {
 const delay=require('node:timers/promises').setTimeout;
 const rows=[];
 for(let i=0;i<5;i++) {
   consent=async()=> 'ok'; await mount();await type('Timing fixture');
   const reply=pending(), plan=pending();fixtureReply=()=>reply.promise;refresh=()=>plan.promise;
   const start=performance.now();await press('Send message');
   await delay(120);await act(async()=>reply.resolve({answer:'Timing answer'}));await flush();
   assert.ok(messages().some(m=>m.text==='Timing answer'));
   const visible=performance.now()-start;const busy=!input().props.editable;
   await delay(120);await act(async()=>plan.resolve());await flush();
   rows.push({firstAnswerMs:Math.round(visible),composerBusyAfterAnswer:busy});await unmount();
 }
 console.log(JSON.stringify({fixture:'120ms reply, additional 120ms usage refresh',samples:rows}));
}
(process.argv.includes('--repeat-only') ? reproduceRetry() : process.argv.includes('--latency') ? latency() : main()).catch(e=>{console.error(e);process.exitCode=1;});
