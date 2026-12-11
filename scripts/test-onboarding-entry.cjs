// Execute actual tutorial UI/handlers with native doubles; no network or auth.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const slots = [], effects = [], routes = [], writes = [], announcements = [], offsets = [];
let cursor = 0, dirty, tree, back, focusCleanup, dimensions = {width:320,height:568,fontScale:2};
const jsx = (type, props) => ({type,props:props||{}});
const hooks = {
  useState(initial) { const i=cursor++; if(!(i in slots)) slots[i]=typeof initial==='function'?initial():initial; return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;dirty=true;}]; },
  useRef(initial) {const i=cursor++;return slots[i] ||= {current:initial};},
  useMemo:f=>f(), useCallback:f=>f, useEffect:f=>effects.push(f),
};
const native = {
  Platform:{OS:'android'},StyleSheet:{create:v=>v},
  useWindowDimensions:()=>dimensions,
  AccessibilityInfo:{announceForAccessibility:s=>announcements.push(s)},
  BackHandler:{addEventListener:(name,fn)=>{assert.equal(name,'hardwareBackPress');back=fn;return{remove(){back=null;}};}},
  ...Object.fromEntries(['FlatList','Image','Pressable','ScrollView','Text','View'].map(n=>[n,n])),
};
const source = fs.readFileSync(path.join(root,'app/(onboarding)/tutorial.tsx'),'utf8');
// The existing Nova/Lunis tour keeps the same artwork and slide order.
const original = require('node:child_process').execFileSync('git',
 ['show','426c3b53d6657aba4a12b7a702143029469b9b9a:app/(onboarding)/tutorial.tsx'],
 {cwd:root,encoding:'utf8'});
const images = value => Array.from(value.matchAll(/image: require\("([^"\n]+)"\)/g), m => m[1]);
assert.deepEqual(images(source), images(original), 'Original Nova/Lunis tutorial artwork order preserved');

const sandbox={exports:{},console,require(name){
 if(name==='react')return {...hooks,default:hooks};
 if(name==='react/jsx-runtime')return {jsx,jsxs:jsx};
 if(name==='react-native')return native;
 if(name==='expo-router')return {useRouter:()=>({replace:r=>routes.push(r)}),useFocusEffect:f=>{effects.push(()=>{focusCleanup?.();focusCleanup=f();});}};
 if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({top:20,bottom:34})};
 if(name==='../_lib/screenChrome')return {BACK_TAP_TARGET:44,topSafePadding:n=>n+12};
 if(name==='expo-haptics')return {selectionAsync:async()=>{}};
 if(name==='@react-native-async-storage/async-storage')return {default:{setItem:async(...a)=>writes.push(a)}};
 if(name.endsWith('.png'))return 1;
 throw Error(name);
}};
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,sandbox);
function nodes(node) {if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(n=>nodes(n));return [node,...nodes(node.props.children)];}
function text(n){if(typeof n==='string')return n;if(!n)return'';if(Array.isArray(n))return n.map(text).join('');return text(n.props?.children);}
function render(){cursor=0;dirty=false;effects.length=0;tree=sandbox.exports.default();const list=nodes(tree).find(n=>n.type==='FlatList');list.props.ref({scrollToOffset:o=>offsets.push(o)});effects.forEach(f=>f());}
async function settle(){for(let i=0;i<10;i++){await Promise.resolve();if(dirty)render();}}
async function press(label){const n=nodes(tree).find(n=>n.type==='Pressable'&&(n.props.accessibilityLabel||text(n))===label);assert.ok(n,label);assert.equal(n.props.accessibilityRole,'button');n.props.onPress();await settle();}
(async()=>{
 render();assert.equal(back(),false,'First slide preserves system Back');
 assert.equal(writes.length,0,'Opening tour makes no persistence write');
 const initialList=nodes(tree).find(n=>n.type==='FlatList');
 initialList.props.onMomentumScrollEnd({nativeEvent:{contentOffset:{x:-320}}});await settle();
 assert.ok(text(tree).includes('Step 1 of 8'),'Elastic overscroll cannot select a missing slide');
 await press('Next');assert.equal(back(),true);await settle();assert.ok(text(tree).includes('Step 1 of 8'),'Android Back returns to previous slide');
 await press('Next');await press('Previous step');assert.ok(text(tree).includes('Step 1 of 8'));
 for(let i=0;i<7;i++)await press('Next');
 assert.ok(text(tree).includes('Finish tour'),'Final action does not imply forced account');
 const list=nodes(tree).find(n=>n.type==='FlatList');
 const hidden=list.props.renderItem({item:list.props.data[0]});assert.equal(hidden.props.importantForAccessibility,'no-hide-descendants');
 const current=list.props.renderItem({item:list.props.data[7]});assert.equal(current.type,'ScrollView');assert.equal(current.props.importantForAccessibility,'auto');
 dimensions={...dimensions,width:568};render();assert.equal(offsets.at(-1).offset,7*568,'Rotation preserves current slide');
 await press('Finish tour');assert.equal(writes.length,1);assert.equal(writes[0][0],'onboarding.tutorial.done.v2');assert.equal(routes[0],'/','Existing finish route preserved');
 assert.ok(announcements.some(s=>s.includes('Step 8 of 8')));
 focusCleanup();assert.equal(back,null,'Back listener removed on blur');
 console.log('PASS: real tutorial Next/Previous, Android Back/default exit, rotation, inactive-slide accessibility, announcements and unchanged completion route/storage.');
})().catch(e=>{console.error(e);process.exitCode=1;});
