'use strict';
// Real screens; native capture/linking/providers are fixtures. No external requests.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const React=require('react'),{create,act}=require('react-test-renderer'),ts=require('typescript');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const root=process.env.NOVA_TEST_ROOT||path.resolve(__dirname,'..'),noop=()=>{};
function deferred(){let resolve,reject;const promise=new Promise((y,n)=>{resolve=y;reject=n;});return{promise,resolve,reject};}
function fixture(){
 const f={list:[{id:'fixture-cert',userId:'fixture-owner',quizTitle:'Fixture Physics',name:'Recorded Name',scorePct:92,dateISO:'2026-12-01T12:00:00Z'}],reads:0,timers:[],captures:0,shares:[],prints:[],alerts:[],links:[]};
 const native=Object.fromEntries(['View','Text','Pressable','ScrollView','Image'].map(n=>[n,n]));
 Object.assign(native,{StyleSheet:{create:x=>x},Platform:{OS:'ios'},useWindowDimensions:()=>({width:320,height:568}),Linking:{openURL:async url=>f.links.push(url)},Alert:{alert:(...args)=>f.alerts.push(args)}});
 const mocks={react:React,'react/jsx-runtime':require('react/jsx-runtime'),'react-native':native,
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0})},'expo-constants':{default:{expoConfig:{extra:{}}},__esModule:true},
  'expo-router':{useFocusEffect:cb=>React.useEffect(()=>{f.focus=cb;return cb();},[cb])},
  'expo-linear-gradient':{LinearGradient:'Gradient'},
  'expo-linking':{openURL:async url=>{f.links.push(url);if(f.linkGate)await f.linkGate.promise;if(f.linkFailure)throw Error('Fixture link rejection');}},
  '@react-native-async-storage/async-storage':{getItem:async()=>f.legacy??null},
  'react-native-view-shot':{captureRef:async()=>{f.captures++;if(f.captureGate)await f.captureGate.promise;if(f.captureFailure)throw Error('Fixture capture failure');return 'file:///fixture-certificate.png';}},
  'expo-sharing':{shareAsync:async uri=>f.shares.push(uri)},'expo-print':{printAsync:async data=>f.prints.push(data)}};
 const byName={UserContext:{useUser:()=>({user:{username:'Fixture Learner'}})},
  ThemeContext:{useTheme:()=>({tokens:{gradient:['#000','#123'],text:'#fff',cardText:'#ddd',accent:'#0ff',border:'#456',isDark:true}})},
  CertificateView:{default:props=>React.createElement('Certificate',props),__esModule:true},
  certificates:{listCertificates:async()=>{f.reads++;if(f.listGate)return f.listGate.promise;if(f.listFailure)throw Error('Fixture list failure');return f.list;},createCertificate:async()=>{throw Error('No awards allowed');}}};
 f.mount=async file=>{
  const source=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const mod={exports:{}};new Function('require','module','exports','fetch','setTimeout','alert',source)(name=>{
   if(mocks[name])return mocks[name];if(byName[path.basename(name)])return byName[path.basename(name)];throw Error('Unexpected dependency '+name);
  },mod,mod.exports,()=>{throw Error('Network forbidden');},fn=>{f.timers.push(fn);return f.timers.length;},(...args)=>f.alerts.push(args));
  f.Component=mod.exports.default;await act(async()=>{f.tree=create(React.createElement(f.Component));});
 };
 f.text=()=>JSON.stringify(f.tree.toJSON());
 f.button=text=>f.tree.root.findAll(n=>n.type==='Pressable'&&n.findAll(c=>c.type==='Text'&&c.children.includes(text)).length)[0];
 f.press=async b=>act(async()=>{await b.props.onPress();});
 f.flush=async()=>act(async()=>{for(const fn of f.timers.splice(0))fn();});
 f.close=async()=>act(async()=>f.tree.unmount());return f;
}
test('certificates reads earned list once per focus instead of twice on entry',async()=>{
 const f=fixture();await f.mount('app/(tabs)/certificates.tsx');assert.equal(f.reads,1);await act(async()=>{await f.focus();});assert.equal(f.reads,2);await f.close();
});
test('certificates distinguishes pending, rejected and successfully empty reads',async()=>{
 const f=fixture();f.listGate=deferred();await f.mount('app/(tabs)/certificates.tsx');assert.match(f.text(),/Loading earned certificates/);assert.doesNotMatch(f.text(),/No unlocked certificates yet/);
 await act(async()=>f.listGate.reject(Error('Fixture read failure')));assert.match(f.text(),/Certificates could not be loaded/);assert.doesNotMatch(f.text(),/No unlocked certificates yet/);
 f.listGate=null;f.list=[];await act(async()=>{await f.focus();});assert.match(f.text(),/No unlocked certificates yet/);await f.close();
});
test('certificates repeated share and print taps produce one capture with original record',async()=>{
 const f=fixture();f.captureGate=deferred();await f.mount('app/(tabs)/certificates.tsx');const share=f.button('Generate & Share'),print=f.button('Generate & Print');
 await act(async()=>{share.props.onPress();share.props.onPress();print.props.onPress();});const preparing=f.text().includes('Preparing…');
 await f.flush();assert.equal(f.captures,1);assert.equal(f.shares.length,0);
 const actual=f.tree.root.findAllByType('Certificate').find(n=>n.props.topic==='Fixture Physics');assert.equal(actual.props.username,'Fixture Learner');assert.equal(actual.props.scorePct,92);
 const busy=f.tree.root.findAll(n=>n.type==='Pressable'&&n.props.accessibilityState?.busy).map(n=>({disabled:n.props.disabled}));
 await act(async()=>f.captureGate.resolve());assert.deepEqual(f.shares,['file:///fixture-certificate.png']);assert.equal(f.prints.length,0);assert.ok(preparing);assert.equal(busy.length,2);assert.ok(busy.every(n=>n.disabled));
 assert.equal(f.button('Generate & Share').props.disabled,false);await f.close();
});
test('certificates capture failure recovers existing actions and print retry uses one new capture',async()=>{
 const f=fixture();f.captureFailure=true;await f.mount('app/(tabs)/certificates.tsx');await f.press(f.button('Generate & Share'));await f.flush();
 assert.equal(f.captures,1);assert.equal(f.alerts.length,1);assert.equal(f.button('Generate & Print').props.disabled,false);
 f.captureFailure=false;await f.press(f.button('Generate & Print'));await f.flush();assert.equal(f.captures,2);assert.deepEqual(f.prints,[{uri:'file:///fixture-certificate.png'}]);await f.close();
});
test('certificates existing actions are named and offscreen capture is hidden from accessibility',async()=>{
 const f=fixture();await f.mount('app/(tabs)/certificates.tsx');
 const share=f.tree.root.findByProps({accessibilityLabel:'Share certificate: Fixture Physics'});assert.equal(share.props.accessibilityRole,'button');
 const hidden=f.tree.root.findByProps({importantForAccessibility:'no-hide-descendants'});assert.equal(hidden.props.accessibilityElementsHidden,true);
 const style=share.props.style[0];assert.equal(style.minHeight,48);assert.match(f.text(),/Example only/);await f.close();
});
test('discord rejected OS open is reported and retry recovers without unhandled rejection',async()=>{
 const f=fixture();f.linkFailure=true;await f.mount('app/(tabs)/discord.tsx');await f.press(f.button('Open Discord'));
 assert.equal(f.alerts.length,1);assert.equal(f.alerts[0][0],'Could not open Discord');assert.match(f.alerts[0][1],/Select and copy/);
 assert.equal(f.button('Open Discord').props.disabled,false);f.linkFailure=false;await f.press(f.button('Open Discord'));
 assert.equal(f.links.length,2);assert.equal(f.alerts.length,1);await f.close();
});
test('discord same-batch repeat taps dispatch one pending OS open',async()=>{
 const f=fixture();f.linkGate=deferred();await f.mount('app/(tabs)/discord.tsx');const button=f.button('Open Discord');
 await act(async()=>{button.props.onPress();button.props.onPress();button.props.onPress();});assert.equal(f.links.length,1);
 const opening=f.button('Opening Discord…');assert.equal(opening.props.disabled,true);assert.deepEqual(opening.props.accessibilityState,{disabled:true,busy:true});
 await act(async()=>f.linkGate.resolve());assert.equal(f.button('Open Discord').props.disabled,false);assert.equal(f.alerts.length,0);await f.close();
});
test('discord fallback URL is selectable and unchanged with accessible external action',async()=>{
 const f=fixture();await f.mount('app/(tabs)/discord.tsx');const url='https://discord.gg/NR9PAjtrg';
 const link=f.tree.root.findByProps({accessibilityLabel:'Discord invite: '+url});assert.equal(link.props.selectable,true);assert.deepEqual(link.children,[url]);
 const action=f.tree.root.findByProps({accessibilityLabel:'Open Nova Tutoring Discord invite'});assert.equal(action.props.accessibilityRole,'button');
 assert.match(action.props.accessibilityHint,/outside Nova Tutoring/);assert.equal(action.props.style({pressed:false})[0].minHeight,48);
 await f.press(action);assert.deepEqual(f.links,[url]);await f.close();
});
