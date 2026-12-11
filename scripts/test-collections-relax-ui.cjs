'use strict';
// Real screens, synthetic providers and deterministic timer/animation controls.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ts=require('typescript'),React=require('react'),{create,act}=require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const root=process.env.NOVA_TEST_ROOT||path.resolve(__dirname,'..');
const noop=()=>{};
function fixture(){
  const f={owner:'fixture-owner',topics:[{id:'a',title:'Set A',cards:[{id:'shared',front:'A question',back:'A secret answer'}]},
    {id:'b',title:'Set B',cards:[{id:'shared',front:'B question',back:'B secret answer'}]}],saved:[],removed:[],animations:[],intervals:new Map(),timers:[],haptics:[]};
  class Value{constructor(n){this.n=n;}setValue(n){this.n=n;}stopAnimation(){}interpolate({inputRange,outputRange}){return this.n===inputRange[0]?outputRange[0]:outputRange.at(-1);}}
  const native=Object.fromEntries(['View','Text','TextInput','Pressable','ScrollView','KeyboardAvoidingView'].map(n=>[n,n]));
  native.StyleSheet={create:x=>x};native.Platform={OS:'ios'};
  native.Animated={Value,View:'AnimatedView',timing:(value,config)=>{f.animations.push(config);return{start:cb=>{value.setValue(config.toValue);cb?.({finished:true});},stop:noop};}};
  native.Easing={inOut:x=>x,out:x=>x,in:x=>x,quad:'quad',cubic:'cubic'};
  native.FlatList=({data,renderItem,keyExtractor,ListHeaderComponent,ListEmptyComponent,...props})=>React.createElement('FlatList',props,ListHeaderComponent,
    data?.length?data.map((item,index)=>React.createElement(React.Fragment,{key:keyExtractor?.(item,index)??index},renderItem({item,index}))):ListEmptyComponent);
  const haptic=async()=>{f.haptics.push(1);if(f.hapticFailure)throw Error('Unavailable haptics');};
  const mocks={react:React,'react/jsx-runtime':require('react/jsx-runtime'),'react-native':native,'expo-linear-gradient':{LinearGradient:'Gradient'},
    '@expo/vector-icons':{Ionicons:'Icon'},'expo-haptics':{selectionAsync:haptic,impactAsync:haptic,notificationAsync:haptic,ImpactFeedbackStyle:{Light:1,Medium:2},NotificationFeedbackType:{Success:1,Error:2}}};
  const byName={CollectionsContext:{useCollections:()=>({ownerKey:f.owner,topics:f.topics,addCard:async(...args)=>{f.saved.push(args);if(f.saveFailure)throw Error('Fixture disk failure');},removeCard:async(...args)=>f.removed.push(args)})},
    ThemeContext:{useTheme:()=>({tokens:{gradient:['#000','#123'],text:'#fff',cardText:'#ddd',accent:'#0ff',card:'#123',border:'#456',isDark:true}})},
    UserContext:{useUser:()=>({session:{user:{id:'fixture-owner'}}})},usePracticeSession:{usePracticeSession:noop},SoundBar:{default:'SoundBar',__esModule:true}};
  f.mount=async file=>{
    const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    const mod={exports:{}};new Function('require','module','exports','fetch','setTimeout','setInterval','clearInterval',code)(name=>{
      if(mocks[name])return mocks[name];if(byName[path.basename(name)])return byName[path.basename(name)];throw Error('Unexpected dependency '+name);
    },mod,mod.exports,()=>{throw Error('Network forbidden');},fn=>{f.timers.push(fn);return f.timers.length;},fn=>{const id=Symbol();f.intervals.set(id,fn);return id;},id=>f.intervals.delete(id));
    f.Component=mod.exports.default;await act(async()=>{f.tree=create(React.createElement(f.Component));});
  };
  f.text=()=>JSON.stringify(f.tree.toJSON());
  f.visibleText=()=>{function walk(n){if(n==null)return '';if(typeof n==='string')return n;if(Array.isArray(n))return n.map(walk).join(' ');
    const style=Array.isArray(n.props?.style)?Object.assign({},...n.props.style):n.props?.style;
    if(n.type==='AnimatedView'&&style?.opacity===0)return '';return walk(n.children);}
    return walk(f.tree.toJSON()).replace(/\s+/g," ").trim();};
  f.button=text=>f.tree.root.findAll(n=>n.type==='Pressable'&&n.findAll(c=>c.type==='Text'&&c.children.includes(text)).length)[0];
  f.named=label=>f.tree.root.findAll(n=>n.type==='Pressable'&&n.props.accessibilityLabel===label)[0];
  f.input=placeholder=>f.tree.root.findByProps({placeholder});
  f.press=async button=>act(async()=>{await button.props.onPress();});
  f.type=async(input,text)=>act(async()=>input.props.onChangeText(text));
  f.card=()=>f.tree.root.findAll(n=>typeof n.type==='function'&&n.type.name==='CardRow')[0];
  f.flip=()=>f.card().findAllByType('Pressable')[0];
  f.tick=async()=>act(async()=>{for(const fn of [...f.intervals.values()])fn();});
  f.close=async()=>act(async()=>f.tree.unmount());return f;
}
test('collections mounts only the visible face and keeps removal outside flip buttons',async()=>{
  const f=fixture();await f.mount('app/(tabs)/collections.tsx');assert.doesNotMatch(f.text(),/A secret answer/);
  assert.equal(f.animations.length,0);await f.press(f.flip());assert.match(f.visibleText(),/A secret answer/);
  assert.doesNotMatch(f.card().findAllByType('Text').map(n=>n.children.join('')).join(' '),/A question/);
  const remove=f.named('Remove saved card: A question');
  for(let parent=remove.parent;parent;parent=parent.parent)assert.notEqual(parent.type,'Pressable','nested button');
  await f.press(remove);assert.deepEqual(f.removed,[['a','shared']]);assert.equal(f.animations.length,0);await f.close();
});
test('collections set-local card IDs cannot carry revealed state between sets',async()=>{
  const f=fixture();await f.mount('app/(tabs)/collections.tsx');await f.press(f.flip());assert.match(f.visibleText(),/A secret answer/);
  await f.press(f.button('Set B'));assert.match(f.visibleText(),/B question/);assert.doesNotMatch(f.visibleText(),/B secret answer/);
  await f.press(f.button('Set A'));assert.match(f.visibleText(),/A question/);assert.doesNotMatch(f.visibleText(),/A secret answer/);await f.close();
});
test('collections distinguishes empty search and empty saved cards',async()=>{
  const f=fixture();await f.mount('app/(tabs)/collections.tsx');await f.type(f.input('Search cards…'),'zzzzzz');
  assert.match(f.visibleText(),/No matching cards in this set/);await f.type(f.input('Search cards…'),'');assert.match(f.visibleText(),/A question/);await f.close();
  const g=fixture();g.topics=[];await g.mount('app/(tabs)/collections.tsx');assert.match(g.visibleText(),/create your first card below/);
  assert.equal(g.named('Test the selected set').props.disabled,true);await g.close();
});
test('collections control labels, handled taps and editor payload stay consistent',async()=>{
  const f=fixture();f.hapticFailure=true;await f.mount('app/(tabs)/collections.tsx');
  assert.equal(f.named('Set A, 1 saved cards').props.accessibilityState.selected,true);
  assert.ok(f.tree.root.findAllByType('FlatList').every(n=>n.props.keyboardShouldPersistTaps==='handled'));
  assert.equal(f.named('Add card').props.disabled,true);
  await f.type(f.tree.root.findByProps({accessibilityLabel:'New card question'}),' New question ');
  await f.type(f.tree.root.findByProps({accessibilityLabel:'New card answer'}),' New answer ');
  await f.press(f.named('Add card'));assert.deepEqual(f.saved,[[{front:'New question',back:'New answer'},'a','Set A']]);
  assert.equal(f.tree.root.findByProps({accessibilityLabel:'New card question'}).props.value,'');await f.close();
});
test('collections repeated checks count once and repeated next cannot skip a card',async()=>{
  const f=fixture();f.topics=[{id:'test',title:'Test set',cards:Array.from({length:3},(_,i)=>({id:i,front:'Question '+i,back:'Shared answer'}))}];
  await f.mount('app/(tabs)/collections.tsx');await f.press(f.button('🧠 Test This Set'));
  await f.type(f.input('Type your answer...'),'Shared answer');const check=f.button('Check Answer');
  await act(async()=>{check.props.onPress();check.props.onPress();});assert.match(f.visibleText(),/Correct: 1/);assert.doesNotMatch(f.visibleText(),/Correct: 2/);
  const next=f.button('Next Card');await act(async()=>{next.props.onPress();next.props.onPress();});assert.match(f.visibleText(),/Card 2 of 3/);await f.close();
});
test('collections missed-card retry resets the answer guard and preserves scoring',async()=>{
  const f=fixture();f.topics=f.topics.slice(0,1);await f.mount('app/(tabs)/collections.tsx');await f.press(f.button('🧠 Test This Set'));
  await f.type(f.input('Type your answer...'),'wrong');await f.press(f.button('Check Answer'));assert.match(f.visibleText(),/Correct answer A secret answer/);
  await f.press(f.button('See Results'));const retry=f.tree.root.findAll(n=>n.type==='Pressable'&&n.props.onPress?.name==='retryMissedCards')[0];
  await f.press(retry);await f.type(f.input('Type your answer...'),'A secret answer');await f.press(f.button('Check Answer'));
  assert.match(f.visibleText(),/Correct: 1/);await f.press(f.button('See Results'));assert.match(f.visibleText(),/100/);await f.close();
});
function breathing(f){const text=f.tree.root.findAllByType('AnimatedView')[0].findAllByType('Text');return{phase:text[0].children.join(''),seconds:Number(text[1].children.join(''))};}
test('relax resume label preserves remaining time with one interval and no pause ticks',async()=>{
  const f=fixture();await f.mount('app/(tabs)/relax.tsx');assert.equal(f.intervals.size,0);
  await f.press(f.button('Start'));assert.equal(f.intervals.size,1);await f.tick();await f.tick();
  assert.deepEqual(breathing(f),{phase:'Inhale',seconds:2});await f.press(f.button('Pause'));assert.equal(f.intervals.size,0);
  assert.ok(f.button('Resume'));await f.tick();assert.equal(breathing(f).seconds,2);
  await f.press(f.button('Resume'));assert.equal(f.intervals.size,1);assert.equal(breathing(f).seconds,2);
  await f.press(f.button('Reset'));assert.equal(f.intervals.size,0);assert.deepEqual(breathing(f),{phase:'Inhale',seconds:4});
  assert.ok(f.button('Start'));await f.close();assert.equal(f.intervals.size,0);
});
test('relax changing technique restores Start, timings and existing zero-hold transitions',async()=>{
  const f=fixture();await f.mount('app/(tabs)/relax.tsx');await f.press(f.button('Start'));await f.tick();await f.press(f.button('Pause'));
  await f.press(f.button('Resonant 4-0-6-0'));assert.ok(f.button('Start'));assert.deepEqual(breathing(f),{phase:'Inhale',seconds:4});
  assert.match(f.visibleText(),/Hold after inhale: 0s/);assert.match(f.visibleText(),/Hold after exhale: 0s/);
  await f.press(f.button('Start'));for(let i=0;i<4;i++)await f.tick();assert.deepEqual(breathing(f),{phase:'Exhale',seconds:6});
  for(let i=0;i<6;i++)await f.tick();assert.deepEqual(breathing(f),{phase:'Inhale',seconds:4});
  assert.equal(f.intervals.size,1);await f.close();assert.equal(f.intervals.size,0);
});
test('relax Box phases retain four-second holds and one active interval',async()=>{
  const f=fixture();await f.mount('app/(tabs)/relax.tsx');await f.press(f.button('Start'));
  for(const phase of ['Hold','Exhale','Hold','Inhale']){for(let i=0;i<4;i++)await f.tick();assert.deepEqual(breathing(f),{phase,seconds:4});assert.equal(f.intervals.size,1);}
  await f.close();assert.equal(f.intervals.size,0);
});
test('relax controls expose selection, action names, 48-unit targets and dark text',async()=>{
  const f=fixture();await f.mount('app/(tabs)/relax.tsx');assert.equal(f.named('Box 4-4-4-4').props.accessibilityState.selected,true);
  assert.equal(f.named('Start breathing').props.accessibilityRole,'button');
  for(const label of ['Box 4-4-4-4','Start breathing','Reset breathing']){assert.equal(f.named(label).props.style({pressed:false}).minHeight,48);}
  const color=f.button('Start').findAllByType('Text')[0].props.style.color;
  function lum(rgb){return rgb.map(n=>n/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4).reduce((a,n,i)=>a+n*[0.2126,0.7152,0.0722][i],0);}
  const fg=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const bg=[255,230,241].map((n,i)=>n*0.85+[255,110,168][i]*0.15);
  const ratio=(Math.max(lum(fg),lum(bg))+0.05)/(Math.min(lum(fg),lum(bg))+0.05);assert.ok(ratio>=4.5,`text contrast ${ratio}`);
  await f.close();
});
test('relax five named grounding fields retain text across timer and technique changes',async()=>{
  const f=fixture();await f.mount('app/(tabs)/relax.tsx');const labels=['5 things you can see','4 things you can feel','3 things you can hear','2 things you can smell','1 thing you can taste'];
  for(let i=0;i<labels.length;i++)await f.type(f.tree.root.findByProps({accessibilityLabel:labels[i]}),'Fixture '+i);
  await f.press(f.button('Start'));await f.tick();await f.press(f.button('Reset'));await f.press(f.button('4-7-8'));
  for(let i=0;i<labels.length;i++){const input=f.tree.root.findByProps({accessibilityLabel:labels[i]});assert.equal(input.props.value,'Fixture '+i);assert.equal(input.props.style.minHeight,48);}
  await f.close();
});
