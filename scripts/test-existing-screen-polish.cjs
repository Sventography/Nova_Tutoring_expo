'use strict';
// Real screen rendering with synthetic providers. Network calls fail immediately.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { create, act } = require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = process.env.NOVA_TEST_ROOT || path.resolve(__dirname, '..');
const noop = () => {};
function fixture() {
  const f = {unlocked:{one:123},archiveAwardedAt:null,listeners:new Map(),removed:0,routes:[],
    history:[],historyLoads:0,alerts:[],clears:[],study:{ready:true,totalXp:240,level:3,xpIntoLevel:40,xpForNextLevel:100,progress:0.4},topics:[],loads:0};
  const native = Object.fromEntries(['View','Text','Pressable','ScrollView','ActivityIndicator'].map(n=>[n,n]));
  native.SectionList = ({sections,ListHeaderComponent,renderSectionHeader,renderItem,...props}) =>
    React.createElement('SectionList',props,ListHeaderComponent,...sections.map(section=>
      React.createElement(React.Fragment,{key:section.title},renderSectionHeader({section}),
        ...section.data.map(item=>React.createElement(React.Fragment,{key:item.id},renderItem({item}))))));
  Object.assign(native,{StyleSheet:{create:x=>x,absoluteFillObject:{}},Platform:{OS:'ios'},
    DeviceEventEmitter:{addListener:(event,fn)=>{f.listeners.set(event,fn);return {remove:()=>{f.listeners.delete(event);f.removed++;}};}}});
  const router={push:r=>f.routes.push(r),replace:r=>f.routes.push(r),canGoBack:()=>false,back:()=>f.routes.push('back')};
  const mocks={react:React,'react/jsx-runtime':require('react/jsx-runtime'),'react-native':native,
    'expo-linear-gradient':{LinearGradient:'LinearGradient'},'@expo/vector-icons':{Ionicons:'Ionicons'},
    'react-native-confetti-cannon':{default:'Confetti',__esModule:true},
    'expo-haptics':{notificationAsync:async()=>{},NotificationFeedbackType:{Success:'success'}},
    'expo-router':{useRouter:()=>router,useFocusEffect:cb=>React.useEffect(cb,[cb])},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0})}};
  const byName={
    useAuthAlert:{useAuthAlert:()=>({feedback:null,alert:(...args)=>f.alerts.push(args)})},
    quizHistory:{getAll:async owner=>{assert.equal(owner,'synthetic-owner');f.historyLoads++;if(f.historyGate)return f.historyGate;return f.history;},clear:async owner=>f.clears.push(owner)},
    topicTaxonomy:{SUBJECT_KEYS:['science'],SUBJECT_LABELS:{science:'Science'},classifyTopic:()=>({subject:'science',subjectLabel:'Science',discipline:'physics'})},
    AchievementsContext:{useAchievements:()=>({unlocked:f.unlocked}),ACHIEVEMENT_EVENT:'unlock'},
    achievements:{ACHIEVEMENT_LIST:[{id:'one',title:'One',coins:5},{id:'two',title:'Two',coins:10}]},
    ThemeContext:{useTheme:()=>({tokens:{gradient:['#000','#111'],accent:'#0ff',text:'#fff',cardText:'#ddd',card:'#123',isDark:true}})},
    IslandDecorationContext:{useIslandDecorations:()=>({archiveAwardedAt:f.archiveAwardedAt})},
    StudyProgressContext:{useStudyProgress:()=>f.study},
    UserContext:{useUser:()=>({ready:true,session:{user:{id:'synthetic-owner'}}})},
    screenChrome:{BACK_TAP_TARGET:48,topSafePadding:n=>n}, archiveArtifacts:{FOCUS_MARGIN:'Fixture clue'},
    focusPracticeInsights:{getFocusTopicInsights:async owner=>{assert.equal(owner,'synthetic-owner');f.loads++;if(f.gate)return f.gate;return f.topics;}},
    argState:{getArgDiscoveryState:async()=>({focusPracticeUnlocked:false}),markFocusPracticeNoteDiscovered:async()=>{}}};
  f.mount=async file=>{
    const filename=path.join(root,file);
    const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    const mod={exports:{}};
    new Function('require','module','exports','fetch',code)(name=>{
      if(mocks[name])return mocks[name];
      if(byName[path.basename(name)])return byName[path.basename(name)];
      throw Error('Unexpected dependency '+name);
    },mod,mod.exports,()=>{throw Error('Network forbidden');});
    f.Component=mod.exports.default;
    await act(async()=>{f.tree=create(React.createElement(f.Component));});
  };
  f.text=()=>JSON.stringify(f.tree.toJSON());
  f.close=async()=>act(async()=>f.tree.unmount());
  return f;
}
test('earned cards render without any Animated API and event listener is removed',async()=>{
  const f=fixture();await f.mount('app/(tabs)/achievements.tsx');
  assert.match(f.text(),/One/);assert.equal(f.listeners.size,1);
  await f.close();assert.equal(f.listeners.size,0);assert.equal(f.removed,1);
});
test('level progress exposes remaining XP and spoken value',async()=>{
  const f=fixture();await f.mount('app/(tabs)/achievements.tsx');
  assert.match(f.text(),/60.*XP to Study Level.*4/);
  const bar=f.tree.root.findByProps({accessibilityRole:'progressbar'});
  assert.deepEqual(bar.props.accessibilityValue,{min:0,max:100,now:40,text:'40 of 100 XP toward Study Level 4'});
  await f.close();
});
test('loading level exposes no numeric placeholder or progressbar',async()=>{
  const f=fixture();f.study.ready=false;await f.mount('app/(tabs)/achievements.tsx');
  assert.doesNotMatch(f.text(),/Study Level 3|LV 3/);
  assert.equal(f.tree.root.findAllByProps({accessibilityRole:'progressbar'}).length,0);await f.close();
});
test('earned, locked and First Twenty counts follow actual cards',async()=>{
  const f=fixture();f.archiveAwardedAt=456;await f.mount('app/(tabs)/achievements.tsx');
  assert.match(f.text(),/Unlocked Achievements \(2\)/);assert.match(f.text(),/More to Unlock \(1\)/);
  assert.match(f.text(),/First Twenty/);await f.close();
});
test('fresh badge list omits an empty earned section',async()=>{
  const f=fixture();f.unlocked={};await f.mount('app/(tabs)/achievements.tsx');
  assert.doesNotMatch(f.text(),/Unlocked Achievements/);assert.match(f.text(),/Achievements \(2\)/);await f.close();
});
function summaries(f) {
  return f.tree.root.findAll(n=>n.type==='Text' && n.props.style?.fontSize===28).map(n=>n.children.join(''));
}
const topic=(id,title,level='high')=>({topicId:id,title,level,focusScore:70,latestPercent:50,averagePercent:60,
  unresolvedMistakes:3,repeatMisses:2,attempts:4,uniqueMistakes:3,recoveredAnswers:1});
test('focus summaries remain unknown through loading/failure, then recover on existing retry',async()=>{
  const f=fixture();let reject;f.gate=new Promise((_,n)=>{reject=n;});
  await f.mount('app/focus-practice.tsx');assert.deepEqual(summaries(f),['—','—']);
  await act(async()=>reject(Error('synthetic history failure')));
  assert.deepEqual(summaries(f),['—','—']);
  f.gate=null;f.topics=[topic('physics','Physics')];
  await act(async()=>{await f.tree.root.findByProps({accessibilityLabel:'Retry loading practice history'}).props.onPress();});
  assert.deepEqual(summaries(f),['1','3']);assert.equal(f.loads,2);await f.close();
});
test('focus empty success shows real zeroes and accurate current guidance',async()=>{
  const f=fixture();await f.mount('app/focus-practice.tsx');
  assert.deepEqual(summaries(f),['0','0']);assert.match(f.text(),/Build your practice list/);
  assert.doesNotMatch(f.text(),/next phase|mini-tests/);assert.match(f.text(),/does not award normal quiz coins/);await f.close();
});
test('topic buttons keep exact existing routes, rank order and explicit metrics',async()=>{
  const f=fixture();f.topics=[topic('physics','Physics'),topic('art','Art','low')];await f.mount('app/focus-practice.tsx');
  assert.match(f.text(),/Start here/);assert.match(f.text(),/latest quiz/);assert.match(f.text(),/quiz average/);
  for(const t of f.topics){
    const button=f.tree.root.findByProps({accessibilityLabel:`Practice ${t.title}`});
    assert.equal(button.props.accessibilityRole,'button');
    await act(async()=>button.props.onPress());
  }
  assert.deepEqual(f.routes,f.topics.map(t=>({pathname:'/focus-practice-session',params:{topicId:t.topicId,title:t.title}})));
  await act(async()=>f.tree.root.findByProps({accessibilityLabel:'Go back'}).props.onPress());
  assert.equal(f.routes.at(-1),'/quiz');await f.close();
});
function historyRows(count) {
  return Array.from({length:count},(_,i)=>({topicId:'physics',title:'Physics',correct:5,total:10,percent:50,finishedAt:1700000000000+i*1000}));
}
for(const count of [1,2,3]) test(`history ${count}-attempt topic toggles on first tap and back`,async()=>{
  const f=fixture();f.history=historyRows(count);await f.mount('app/(tabs)/history.tsx');
  // Locate the original control by layout too, so this reproduces the pre-fix bug
  // independently of the newly added accessibility labels.
  const button=()=>f.tree.root.findAll(n=>n.type==='Pressable'&&n.props.style?.minHeight===56)[0];
  const attempts=()=>f.tree.root.findAll(n=>typeof n.type==='function'&&n.type.name==='AttemptRow').length;
  const initial=count<=2;assert.equal(attempts(),initial?count:0);
  await act(async()=>button().props.onPress());assert.equal(attempts(),initial?0:count);
  await act(async()=>button().props.onPress());assert.equal(attempts(),initial?count:0);await f.close();
});
test('history view and subject states follow existing controls; clear stays confirmed',async()=>{
  const f=fixture();f.history=historyRows(1);await f.mount('app/(tabs)/history.tsx');
  const button=label=>f.tree.root.findByProps({accessibilityLabel:label});
  assert.equal(button('By Subject').props.accessibilityState.selected,true);
  await act(async()=>button('Science').props.onPress());assert.equal(button('Science').props.accessibilityState.expanded,false);
  await act(async()=>button('Recent').props.onPress());assert.equal(button('Recent').props.accessibilityState.selected,true);
  assert.equal(f.tree.root.findAllByProps({accessibilityLabel:'Science'}).length,0);
  await act(async()=>button('Open Focus Practice').props.onPress());assert.equal(f.routes.at(-1),'/focus-practice');
  await act(async()=>button('Clear quiz history').props.onPress());assert.deepEqual(f.clears,[]);
  assert.equal(f.alerts[0][0],'Clear quiz history?');assert.equal(f.alerts[0][2][0].style,'cancel');
  await act(async()=>{f.alerts[0][2][1].onPress();});assert.deepEqual(f.clears,['synthetic-owner']);await f.close();
});
test('history summary distinguishes read failure from empty and recovers',async()=>{
  const f=fixture();let reject;f.historyGate=new Promise((_,n)=>{reject=n;});await f.mount('app/(tabs)/history.tsx');
  const values=()=>f.tree.root.findAll(n=>typeof n.type==='function'&&n.type.name==='SummaryCard').map(n=>n.props.value);
  assert.deepEqual(values(),['—','—','—','—']);await act(async()=>reject(Error('synthetic read failure')));
  assert.deepEqual(values(),['—','—','—','—']);f.historyGate=null;f.history=historyRows(1);
  const retry=f.tree.root.findAll(n=>n.type==='Pressable'&&n.props.onPress&&JSON.stringify(n.children.map(c=>typeof c==='string'?c:c.props.children)).includes('could not be loaded'))[0];
  await act(async()=>{await retry.props.onPress();});assert.deepEqual(values(),['1','1','1','50%']);await f.close();
});
