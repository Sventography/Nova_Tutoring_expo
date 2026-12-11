'use strict';
// Render real learning screens with fixture services; never contact a backend.
// Run: node --test scripts/test-learning-ui.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const React = require('react');
const {create, act} = require('react-test-renderer');
const ts = require('typescript');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');
const noop = () => {};
const asyncNoop = async () => {};
const tokens = {text:'#fff', cardText:'#ccc', bg:'#000', card:'#123', border:'#456', accent:'#0ff'};
const host = name => name;
const native = Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','FlatList','ActivityIndicator'].map(n => [n,host(n)]));
native.FlatList = ({data,renderItem,...props}) => React.createElement('FlatList',props,
  data?.map((item,index)=>React.createElement(React.Fragment,{key:index},renderItem({item,index}))));
Object.assign(native, {StyleSheet:{create:x=>x}, Platform:{OS:'ios'}, AppState:{addEventListener:()=>({remove:noop})},
  BackHandler:{addEventListener:()=>({remove:noop})}, Alert:{alert:noop}, useWindowDimensions:()=>({width:390,height:844})});
function deferred() { let resolve, reject; const promise = new Promise((y,n)=>{resolve=y;reject=n;}); return {promise,resolve,reject}; }
function fixture() {
  const f = {owner:'fixture-owner', params:{id:'abstract-algebra-intro',title:'Abstract Algebra'}, routes:[], disk:new Map(),
    notes:[], walletCalls:[], history:[], timers:[], cache:null, saveFailure:false, review:false};
  const storage = {getItem:async k=>f.disk.get(k)??null, setItem:async(k,v)=>{f.disk.set(k,v);}, removeItem:async k=>{f.disk.delete(k);}};
  const router = {push:r=>f.routes.push(r),replace:r=>f.routes.push(r),navigate:r=>f.routes.push(r),canGoBack:()=>false,back:noop};
  const quiz = {resume:async()=>({state:f.question,topic:f.params.id}),answer:async()=>f.receipt,restart:asyncNoop};
  f.question = {status:'question',attempt_id:'fixture-attempt',question_id:'fixture-question',topic_id:f.params.id,
    step:20,total:20,correct_count:19,prompt:'Fixture question absent from local cards', choices:['A','B','C','D']};
  f.complete = {status:'complete',attempt_id:'fixture-attempt',correct_count:20,total:20,island_quiz_xp:90};
  f.receipt = {status:'answered',correct:true,coins_awarded:5,balance:105,next:f.complete};
  const mocks = {
    'react':React, 'react/jsx-runtime':require('react/jsx-runtime'), 'react-native':native,
    'expo-router':{useRouter:()=>router,useLocalSearchParams:()=>f.params,useFocusEffect:noop,useSegments:()=>['(tabs)']},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0})},
    'expo-linear-gradient':{LinearGradient:'LinearGradient'}, 'expo-av':{Audio:{}}, 'expo-file-system/legacy':{},
    '@react-native-async-storage/async-storage':storage,
  };
  const byName = {
    ThemeContext:{useTheme:()=>({tokens})}, UserContext:{useUser:()=>({ready:true,session:f.owner?{user:{id:f.owner},access_token:'fixture-token'}:null,user:{id:f.owner}})},
    CoinsContext:{useCoins:()=>({coins:100,refreshCoins:asyncNoop})}, ToastContext:{useToast:()=>({show:noop})},
    IslandContext:{useIsland:()=>({addIslandXp:asyncNoop,refreshIsland:asyncNoop})},
    AchievementsContext:{useAchievements:()=>({})}, StudyProgressContext:{useStudyProgress:()=>({awardQuizStudyXp:async()=>null})},
    useLegendaryCompanions:{useLegendaryCompanions:()=>({chronoExtraMinutes:0,calculateCoinReward:()=>({totalCoins:0})})},
    useQuizCoinEconomy:{useQuizCoinEconomy:()=>({ready:true,dailyActualCoinsEarned:0,dailyActualCoinLimit:150,dailyRegularRemaining:150,
      dailyProgress:0,currentTopicActualCoinsEarned:0,currentTopicActualCoinLimit:100,topicProgress:0,
      perfectBonusActualCoinsEarnedToday:0,perfectBonusPreviewCoins:50,
      awardCorrectAnswer:async()=>({}),awardPerfectBonus:async()=>({})})},
    useServerQuizAchievementAttempt:{useServerQuizAchievementAttempt:()=>({serverBacked:false,recordAnswer:asyncNoop,finishAttempt:asyncNoop,beginNewAttempt:asyncNoop})},
    useVerifiedQuizSession:{useVerifiedQuizSession:()=>quiz},
    deviceCache:{contentCacheKey:()=> 'fixture-cache',readContent:async()=>f.cache,writeContent:asyncNoop,deleteContent:asyncNoop},
    quizHistory:{add:async x=>{f.history.push(x);}}, activityStore:{recordPractice:asyncNoop},
    focusPractice:{recordFocusCorrect:asyncNoop,recordFocusMistake:asyncNoop},
    'achievements-bridge':{quizFinished:noop}, certificates:{createCertificate:asyncNoop},
    dailyQuestEvents:{emitDailyQuestProgress:noop},
    companionActivity:{emitCompanionActivity:noop,emitCompanionStudyContext:noop,quizFinishSummary:()=>'',similarPracticeQuestion:noop},
    journalStorage:{saveJournalCopy:async(owner,copy)=>{
      f.notes.push({owner,copy});
      if(f.noteGate) await f.noteGate.promise;
      if(f.saveFailure) throw Error('fixture disk failure');
      return {reviews:f.review?[{id:copy.id}]:[],syncFailed:true};
    },syncJournal:asyncNoop},
    verifiedWalletRequest:{verifiedWalletRequest:async(...args)=>{f.walletCalls.push(args);return {}; }},
    DiscoveryLabs:{default:()=>null}, LearningAdventure:{default:()=>null}, LessonScenes:{LessonScene:()=>null},
    askPrivacy:{readAskPreference:async()=>false}, ask:{BACKEND_URL:'https://fixture.invalid'},
  };
  const cache = new Map();
  function load(file) {
    file = path.resolve(root,file);
    if(cache.has(file)) return cache.get(file).exports;
    const mod = {exports:{}}; cache.set(file,mod);
    if(file.endsWith('.json')) { mod.exports=JSON.parse(fs.readFileSync(file,'utf8')); return mod.exports; }
    const source = ts.transpileModule(fs.readFileSync(file,'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,
      jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    const req = name => {
      if(Object.hasOwn(mocks,name)) return mocks[name];
      const base = path.basename(name);
      if(Object.hasOwn(byName,base)) return byName[base];
      assert.ok(name.startsWith('.'),'unexpected dependency '+name+' from '+file);
      const rel = path.resolve(path.dirname(file),name);
      const resolved = [rel,rel+'.ts',rel+'.tsx',rel+'.json'].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
      assert.ok(resolved,'missing '+name+' from '+file); return load(resolved);
    };
    new Function('module','exports','require','setTimeout','clearTimeout','fetch',source)(mod,mod.exports,req,
      (fn,ms)=>{f.timers.push({fn,ms});return f.timers.length;},noop,()=>{throw Error('unexpected network call');});
    return mod.exports;
  }
  f.load = load; f.storage = storage; f.quiz = quiz;
  f.mount = async file => {f.Component=load(file).default; await act(async()=>{f.tree=create(React.createElement(f.Component));});};
  f.unmount = async()=>{await act(async()=>{f.tree.unmount();});};
  f.text = () => f.tree.root.findAllByType('Text').map(text).join('\n');
  f.buttons = label => f.tree.root.findAll(n=>n.type==='Pressable'&&(n.props.accessibilityLabel===label||text(n)===label));
  f.press = async label => {const [b]=f.buttons(label);assert.ok(b,'button '+label);assert.ok(!b.props.disabled,'enabled '+label);await act(async()=>{b.props.onPress();});};
  return f;
}
function text(n) {return n.children.map(x=>typeof x==='string'?x:typeof x==='number'?String(x):text(x)).join('');}

test('Discover lesson has a quiz handoff and resume preserves its open step',async()=>{
  const f=fixture(); await f.mount('app/(tabs)/discover.tsx');
  await f.press('Start this lesson');
  await f.press('Next: Try it');
  assert.match(f.text(),/Step .*3.* of 3/);
  const resume=f.tree.root.findAll(n=>n.type==='Pressable'&&text(n).startsWith('Resume:'))[0];
  assert.ok(resume); await act(async()=>{resume.props.onPress();});
  assert.ok(f.buttons('Choose a quiz topic').length);
  await f.press('Choose a quiz topic'); assert.equal(f.routes.at(-1),'/quiz');
  assert.equal(f.notes.length,0); assert.equal(f.walletCalls.length,0);
  await f.unmount();await f.mount('app/(tabs)/quiz/index.tsx');
  const topic=f.tree.root.findAll(n=>n.type==='Pressable'&&text(n).startsWith('Abstract Algebra'))[0];assert.ok(topic);
  await act(async()=>{topic.props.onPress();});
  assert.equal(f.routes.at(-1).pathname,'/quiz/[topic]');assert.equal(f.routes.at(-1).params.id,f.params.id);
  await f.unmount();await f.mount('app/(tabs)/quiz/[topic].tsx');
  await f.press('C');await act(async()=>{f.timers.find(t=>t.ms===650).fn();});
  assert.match(f.text(),/Score:/);assert.equal(f.history.length,1);
  await f.unmount();
});

test('verified answer stays neutral until receipt, blocks repeat taps, then shows result',async()=>{
  const f=fixture(); const pending=deferred(); let answers=0;
  f.quiz.answer=async()=>{answers++;return pending.promise;};
  await f.mount('app/(tabs)/quiz/[topic].tsx');
  const choice=f.buttons('C')[0];
  await act(async()=>{choice.props.onPress();choice.props.onPress();});
  assert.equal(answers,1);assert.match(f.text(),/Checking and saving/);
  const styles=f.load('app/(tabs)/quiz/[topic].tsx').S;
  assert.ok(!f.buttons('C')[0].props.style.includes(styles.choiceWrong));
  assert.ok(!f.buttons('C')[0].props.style.includes(styles.choiceRight));
  assert.equal(f.buttons('Save & leave')[0].props.disabled,true);
  await act(async()=>{pending.resolve(f.receipt);});
  assert.match(f.text(),/Correct\. Your answer is saved/);
  assert.ok(f.buttons('C')[0].props.style.includes(styles.choiceRight));
  assert.ok(!f.buttons('C')[0].props.style.includes(styles.choiceWrong));
  assert.equal(f.history.length,0);
  await act(async()=>{f.timers.find(t=>t.ms===650).fn();});
  assert.match(f.text(),/Score: .*20.* \/ .*20/);
  assert.equal(f.history.length,1);
  await f.unmount();
});

test('Save & leave never creates a result or completion side effects',async()=>{
  const f=fixture();await f.mount('app/(tabs)/quiz/[topic].tsx');
  await f.press('Save & leave');
  assert.equal(f.routes.at(-1),'/(tabs)/quiz');assert.equal(f.history.length,0);
  assert.doesNotMatch(f.text(),/Score:/);await f.unmount();
});

test('cached offline quiz exposes reconnect; repeat retry taps send one resume',async()=>{
  const f=fixture();f.cache={value:f.question};let resumes=0;const pending=deferred();
  f.quiz.resume=async()=>{resumes++;if(resumes===1) throw Error('offline fixture');return pending.promise;};
  await f.mount('app/(tabs)/quiz/[topic].tsx');assert.match(f.text(),/Reconnect and tap Retry/);
  const retry=f.buttons('Retry saved quiz')[0];assert.ok(retry);
  await act(async()=>{retry.props.onPress();retry.props.onPress();});assert.equal(resumes,2);
  await act(async()=>{pending.resolve({state:f.question,topic:f.params.id});});
  await f.press('Save & leave');assert.equal(f.history.length,0);await f.unmount();
});

test('lost answer response recovers through Retry without local completion',async()=>{
  const f=fixture();f.quiz.answer=async()=>{throw Error('lost fixture response');};
  await f.mount('app/(tabs)/quiz/[topic].tsx');await f.press('C');
  assert.ok(f.buttons('Retry saved quiz').length);assert.equal(f.history.length,0);
  f.quiz.resume=async()=>({state:f.complete,topic:f.params.id});
  await f.press('Retry saved quiz');assert.match(f.text(),/Score:/);assert.equal(f.history.length,1);
  await f.unmount();
});

test('verified wrong answer gives readable feedback without an invented answer key',async()=>{
  const f=fixture();f.receipt={...f.receipt,correct:false,coins_awarded:0,next:{...f.complete,correct_count:19}};
  await f.mount('app/(tabs)/quiz/[topic].tsx');await f.press('C');
  assert.match(f.text(),/verified that this answer was not correct/);
  assert.doesNotMatch(f.text(),/"Correct answer"/);assert.equal(f.history.length,0);
  await f.press('Continue');assert.match(f.text(),/Score:/);await f.unmount();
});

async function studioFixture() {
  const f=fixture();
  f.disk.set('@nova/night-studio/v2/account/fixture-owner',JSON.stringify({tonight:['photo','music','weld'],done:[],paid:[],served:{photo:'photo-1',music:'music-1',weld:'weld-1'}}));
  await f.mount('app/night-studio.tsx');return f;
}
async function solvePhoto(f) {
  // Both controls are real Stops buttons; side=8%, height=68%.
  await act(async()=>{f.buttons('Set to 8 percent')[0].props.onPress();});
  await act(async()=>{f.buttons('Set to 68 percent')[1].props.onPress();});
}
test('Night Studio completion opens exact Journal note and advances only this bench',async()=>{
  const f=await studioFixture();f.noteGate=deferred();await solvePhoto(f);
  assert.match(f.text(),/Saving lesson to Journal/);assert.equal(f.buttons('View saved lesson in Journal').length,0);
  await act(async()=>{f.noteGate.resolve();});
  assert.equal(f.notes.length,1);assert.equal(f.notes[0].owner,'fixture-owner');
  assert.equal(f.notes[0].copy.id,'night-studio-photo-1');
  assert.match(f.text(),/saved to Journal/);await f.press('View saved lesson in Journal');
  assert.deepEqual(f.routes.at(-1),{pathname:'/journal',params:{studioNote:'night-studio-photo-1'}});
  const next=f.tree.root.findAll(n=>n.type==='Pressable'&&text(n).startsWith('Next lesson:'))[0];assert.ok(next);
  await act(async()=>{next.props.onPress();next.props.onPress();});
  const saved=JSON.parse(f.disk.get('@nova/night-studio/v2/account/fixture-owner'));
  assert.equal(saved.served.photo,'photo-2');assert.equal(saved.served.music,'music-1');assert.equal(saved.served.weld,'weld-1');
  assert.deepEqual(saved.done,['photo-1']);assert.deepEqual(saved.paid,[]);
  assert.equal(f.notes.length,1);assert.equal(f.walletCalls.length,0);await f.unmount();
});

test('Night Studio save failure offers activity retry and never claims completion',async()=>{
  const f=await studioFixture();f.saveFailure=true;await solvePhoto(f);
  assert.match(f.text(),/Could not confirm the lesson save/);
  assert.equal(f.buttons('View saved lesson in Journal').length,0);
  f.saveFailure=false;await solvePhoto(f);assert.match(f.text(),/saved to Journal/);await f.unmount();
});
