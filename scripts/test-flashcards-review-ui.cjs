'use strict';
// Real screens + real spaced-review model, fixture providers/storage. No network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const {create,act} = require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root=process.env.NOVA_TEST_ROOT||path.resolve(__dirname,'..');
const noop=()=>{};
function deferred(){let resolve,reject;const promise=new Promise((y,n)=>{resolve=y;reject=n;});return {promise,resolve,reject};}
function fixture(){
  const f={topics:[{id:'physics',title:'Physics'},{id:'art',title:'Art'}],routes:[],haptics:[],saved:[],removed:[],awards:0,
    collection:[],params:{topicId:'physics',title:'Physics'},disk:new Map(),reads:[],writes:[]};
  f.cards={physics:[{id:0,front:'Physics question',back:'Physics answer'}],art:[{id:0,front:'Art question',back:'Art answer'}]};
  const native=Object.fromEntries(['View','Text','Pressable','TextInput','ScrollView','ActivityIndicator'].map(n=>[n,n]));
  native.StyleSheet={create:x=>x};
  native.FlatList=({data,renderItem,keyExtractor,ListEmptyComponent,...props})=>React.createElement('FlatList',props,
    data?.length?data.map((item,index)=>React.createElement(React.Fragment,{key:keyExtractor?.(item,index)??index},renderItem({item,index}))):ListEmptyComponent);
  native.Modal=({visible,children,...props})=>visible?React.createElement('Modal',props,children):null;
  const haptic=async name=>{f.haptics.push(name);if(f.hapticFailure)throw Error('Haptics unavailable');};
  const mocks={react:React,'react/jsx-runtime':require('react/jsx-runtime'),'react-native':native,
    'expo-linear-gradient':{LinearGradient:'LinearGradient'},'@expo/vector-icons':{Ionicons:'Ionicons'},
    'expo-router':{useRouter:()=>({push:r=>f.routes.push(r),replace:r=>f.routes.push(r),canGoBack:()=>false,back:noop}),useLocalSearchParams:()=>f.params},
    'expo-haptics':{selectionAsync:()=>haptic('selection'),impactAsync:()=>haptic('impact'),ImpactFeedbackStyle:{Light:'light'}},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0})},
    '@react-native-async-storage/async-storage':{getItem:async key=>{f.reads.push(key);if(f.readGate)return f.readGate.promise;return f.disk.get(key)??null;},
      setItem:async(key,value)=>{f.writes.push({key,value});if(f.saveGate)await f.saveGate.promise;if(f.saveFailure)throw Error('Disk full');f.disk.set(key,value);}}};
  const byName={flashcards:{getTopics:()=>f.topics},cards20:{getTwentyCardsById:id=>f.cards[id]||[]},
    CollectionsContext:{useCollections:()=>({topics:f.collection,addCard:async(...args)=>f.saved.push(args),removeCardByContent:async(...args)=>f.removed.push(args)})},
    ThemeContext:{useTheme:()=>({tokens:{gradient:['#000','#123'],text:'#fff',cardText:'#ddd',accent:'#0ff',card:'#123',border:'#456',isDark:true}})},
    AchievementsContext:{useAchievements:()=>({onFlashcardSaved:()=>f.awards++})},
    UserContext:{useUser:()=>({ready:true,supabaseUserId:'fixture-owner',session:{user:{id:'fixture-owner'}}})},
    usePracticeSession:{usePracticeSession:noop},companionActivity:{emitCompanionStudyContext:noop},screenChrome:{BACK_TAP_TARGET:48,topSafePadding:n=>n}};
  function load(file){
    const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    const mod={exports:{}};
    new Function('require','module','exports','fetch',code)(name=>{
      if(mocks[name])return mocks[name];const base=path.basename(name);if(byName[base])return byName[base];
      if(base==='spacedReview')return load('app/_lib/spacedReview.ts');
      throw Error('Unexpected dependency '+name);
    },mod,mod.exports,()=>{throw Error('Network forbidden');});return mod.exports;
  }
  f.model=()=>load('app/_lib/spacedReview.ts');
  f.findTextButton=text=>f.tree.root.findAll(n=>n.type==='Pressable'&&n.findAll(c=>c.type==='Text'&&c.children.includes(text)).length)[0];
  f.mount=async file=>{f.Component=load(file).default;await act(async()=>{f.tree=create(React.createElement(f.Component));});};
  f.text=()=>JSON.stringify(f.tree.toJSON());
  f.button=label=>f.tree.root.findAll(n=>n.type==='Pressable'&&n.props.accessibilityLabel===label)[0];
  f.press=async button=>act(async()=>{await button.props.onPress();});
  f.close=async()=>act(async()=>f.tree.unmount());
  f.cardButton=()=>f.tree.root.findAll(n=>n.type==='Pressable'&&/^Question:|^Answer:/.test(n.props.accessibilityLabel||''))[0];
  return f;
}
test('flashcards switching topics resets reused numeric card IDs to question side',async()=>{
  const f=fixture();await f.mount('app/(tabs)/flashcards.tsx');
  await f.press(f.cardButton());assert.match(f.cardButton().props.accessibilityLabel,/^Answer: Physics/);
  // Find topic chip by its existing rendered text, independent of new semantics.
  const chip=title=>f.tree.root.findAll(n=>n.type==='Pressable'&&n.findAll(c=>c.type==='Text'&&c.children.includes(title)).length)[0];
  await f.press(chip('Art'));assert.equal(f.cardButton().props.accessibilityLabel,'Question: Art question');
  await f.press(chip('Physics'));assert.equal(f.cardButton().props.accessibilityLabel,'Question: Physics question');await f.close();
});
test('flashcards recall wording, topic state, search and keyboard taps use existing controls',async()=>{
  const f=fixture();await f.mount('app/(tabs)/flashcards.tsx');assert.match(f.text(),/Try answering from memory/);
  const topic=f.tree.root.findAll(n=>n.type==='Pressable'&&n.props.accessibilityState?.selected===true)[0];
  assert.match(topic.props.accessibilityLabel,/Physics/);
  const search=f.tree.root.findByProps({accessibilityLabel:'Search flashcard topics'});
  await act(async()=>search.props.onChangeText('art'));
  const lists=f.tree.root.findAllByType('FlatList');assert.ok(lists.every(n=>n.props.keyboardShouldPersistTaps==='handled'));
  assert.equal(lists[0].findAll(n=>n.type==='Text'&&n.children.includes('Physics')).length,0);
  await f.press(f.button('Smart Review: Physics'));assert.deepEqual(f.routes,[{pathname:'/review',params:{topicId:'physics',title:'Physics'}}]);await f.close();
});
test('flashcards optional haptic failures do not reject flip, select or bookmark',async()=>{
  const f=fixture();f.hapticFailure=true;await f.mount('app/(tabs)/flashcards.tsx');await f.press(f.cardButton());
  await f.press(f.button('Save to Collections: Physics question'));assert.equal(f.saved.length,1);assert.equal(f.awards,1);
  assert.equal(f.tree.root.findAllByType('Modal').length,1);
  const chip=f.tree.root.findAll(n=>n.type==='Pressable'&&n.findAll(c=>c.type==='Text'&&c.children.includes('Art')).length)[0];
  await f.press(chip);assert.match(f.cardButton().props.accessibilityLabel,/^Question: Art/);await f.close();
});
test('flashcards bookmark payload and existing unsave/modal routes are unchanged',async()=>{
  const f=fixture();await f.mount('app/(tabs)/flashcards.tsx');await f.press(f.button('Save to Collections: Physics question'));
  assert.deepEqual(f.saved,[[f.cards.physics[0],'physics','Physics']]);
  const go=f.tree.root.findAll(n=>n.type==='Pressable'&&n.findAll(c=>c.type==='Text'&&c.children.includes('Go to Collections')).length)[0];
  assert.equal(go.props.accessibilityRole,'button');await f.press(go);assert.deepEqual(f.routes,['/collections']);
  assert.equal(f.tree.root.findAllByType('Modal').length,0);await f.close();
  const g=fixture();g.collection=[{title:'Physics',cards:g.cards.physics}];await g.mount('app/(tabs)/flashcards.tsx');
  await g.press(g.button('Remove from Collections: Physics question'));assert.deepEqual(g.removed,[['physics','Physics question','Physics answer']]);
  assert.equal(g.awards,0);assert.equal(g.tree.root.findAllByType('Modal').length,0);await g.close();
});
test('flashcards without topics disables the existing review action',async()=>{
  const f=fixture();f.topics=[];await f.mount('app/(tabs)/flashcards.tsx');
  const button=f.button('Smart Review: Choose a Topic');assert.equal(button.props.disabled,true);assert.deepEqual(f.routes,[]);await f.close();
});
const reviewKey='@nova/spaced-review:v1:fixture-owner:physics';
const validRecord={dueAt:1,intervalDays:1,repetitions:1,ease:2.3};
test('review failed read cannot overwrite unread schedule; reopening recovers it',async()=>{
  const f=fixture();f.disk.set(reviewKey,JSON.stringify({'card-existing-keep':validRecord}));f.readGate=deferred();
  await f.mount('app/review.tsx');await act(async()=>f.readGate.reject(Error('Synthetic disk read failure')));
  // Follow the old destructive path if available, so the baseline reproduces a write.
  const reveal=f.findTextButton('Reveal answer');
  if(reveal){await f.press(reveal);await f.press(f.findTextButton('Got it!'));}
  assert.equal(f.writes.length,0,'unread schedule must never be overwritten');assert.match(f.text(),/Review paused/);
  const back=f.tree.root.findAll(n=>n.type==='Pressable'&&n.props.style?.minHeight===48)[0];await f.press(back);
  assert.deepEqual(f.routes,['/flashcards']);await f.close();f.readGate=null;
  await f.mount('app/review.tsx');await f.press(f.findTextButton('Reveal answer'));await f.press(f.findTextButton('Got it!'));
  assert.deepEqual(JSON.parse(f.disk.get(reviewKey))['card-existing-keep'],validRecord);assert.equal(f.writes.length,1);await f.close();
});
test('review saving feedback reflects one in-flight write despite repeated taps',async()=>{
  const f=fixture();f.saveGate=deferred();await f.mount('app/review.tsx');await f.press(f.findTextButton('Reveal answer'));
  const got=f.findTextButton('Got it!');await act(async()=>{got.props.onPress();got.props.onPress();});
  assert.equal(f.writes.length,1);assert.match(f.text(),/Saving review…/);
  assert.match(f.text(),/0.*reviewed this session/);assert.deepEqual(f.findTextButton('Got it!').props.accessibilityState,{disabled:true,busy:true});
  await act(async()=>f.saveGate.resolve());assert.match(f.text(),/1.*reviewed this session/);
  assert.match(f.text(),/Review complete for now/);await f.close();
});
test('review failed save retains answer and zero progress until rating retry succeeds',async()=>{
  const f=fixture();f.saveFailure=true;await f.mount('app/review.tsx');await f.press(f.findTextButton('Reveal answer'));
  await f.press(f.findTextButton('Got it!'));assert.match(f.text(),/Your answer is still here; tap a rating to retry/);
  assert.match(f.text(),/Physics answer/);assert.match(f.text(),/0.*reviewed this session/);
  assert.equal(f.disk.has(reviewKey),false);assert.equal(f.findTextButton('Got it!').props.disabled,false);
  f.saveFailure=false;await f.press(f.findTextButton('Got it!'));assert.equal(f.writes.length,2);
  assert.match(f.text(),/1.*reviewed this session/);assert.match(f.text(),/Review complete for now/);await f.close();
});
test('review future schedule is up to date rather than a completed session',async()=>{
  const f=fixture();const model=f.model(),card=f.cards.physics[0];
  f.disk.set(reviewKey,JSON.stringify({[model.reviewCardKey(card)]:{...validRecord,dueAt:Date.now()+86400000}}));
  await f.mount('app/review.tsx');assert.match(f.text(),/No cards due right now/);assert.match(f.text(),/0.*reviewed this session/);
  assert.equal(f.findTextButton('Reveal answer'),undefined);assert.equal(f.writes.length,0);await f.close();
});
test('review still-learning preserves existing ten-minute schedule and named action',async()=>{
  const f=fixture();await f.mount('app/review.tsx');await f.press(f.findTextButton('Reveal answer'));
  const button=f.button('Still learning, review in 10 minutes');assert.equal(button.props.accessibilityRole,'button');
  const start=Date.now();await f.press(button);const schedule=JSON.parse(f.disk.get(reviewKey));
  const record=schedule[f.model().reviewCardKey(f.cards.physics[0])];
  assert.ok(record.dueAt>=start+600000&&record.dueAt<=Date.now()+600000);assert.equal(record.repetitions,0);
  assert.match(f.text(),/Review complete for now/);await f.close();
});
test('review no-card topic stays distinct from an up-to-date schedule',async()=>{
  const f=fixture();f.params.topicId='missing';await f.mount('app/review.tsx');
  assert.match(f.text(),/No cards are available for this topic/);assert.equal(f.writes.length,0);await f.close();
});
