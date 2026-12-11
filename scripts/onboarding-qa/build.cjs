// Local-only rendering of the real entry screens with fixture providers.
// Usage: node scripts/onboarding-qa/build.cjs OUTPUT_DIR [BASE_SHA]
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '../..');
const out = path.resolve(process.argv[2]);
const base = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const mocks = `
import React from 'react';
import * as RN from 'react-native-web';
const q = new URLSearchParams(location.search);
export const scale = Number(q.get('scale') || 1);
export const useWindowDimensions = () => ({ ...RN.useWindowDimensions(), fontScale: scale });
const scaled = style => { const s = RN.StyleSheet.flatten(style) || {}; return {...s, fontSize:(s.fontSize || 14)*scale, ...(s.lineHeight ? {lineHeight:s.lineHeight*scale} : {})}; };
export const Text = React.forwardRef((p, ref) => <RN.Text {...p} ref={ref} style={scaled(p.style)}/>);
export const TextInput = React.forwardRef((p, ref) => <RN.TextInput {...p} ref={ref} style={scaled(p.style)}/>);
export * from 'react-native-web';
export const useSafeAreaInsets = () => ({top:20,bottom:16,left:0,right:0});
export const useRouter = () => ({ replace:r => {window.qaRoutes.push(r);}, push:r => {window.qaRoutes.push(r);} });
export const useLocalSearchParams = () => ({mode:q.get('mode') || 'login'});
export const useFocusEffect = cb => React.useEffect(cb, [cb]);
export const useTheme = () => ({tokens:{gradient:['#07111D','#020407'], isDark:true, text:'#F1F5F9',card:'#0B1420',cardText:'#CBD5E1',border:'#26384D',accent:'#38BDF8'}});
export const useUser = () => ({ready:true,loginWithEmailPassword:async (...a)=>{window.qaAuth.push(['login',...a]);throw Error('Fixture: unavailable. Try again.');},resetPassword:async (...a)=>{window.qaAuth.push(['reset',...a]);}});
export const useAuthAlert = () => {const [msg,setMsg]=React.useState('');return {alert:(a,b)=>setMsg(a+': '+b),feedback:msg ? <RN.Text accessibilityRole="alert" style={{color:'white',backgroundColor:'#101827',padding:16}}>{msg}</RN.Text>:null};};
export const LinearGradient = ({colors, ...p}) => <RN.View {...p} style={[p.style,{backgroundImage:'linear-gradient('+colors.join(',')+')'}]}/>;
export const selectionAsync = async()=>{};
export const impactAsync = async()=>{};
export const ImpactFeedbackStyle = {Medium:'medium'};
export const openURL = async u=>{window.qaRoutes.push(u);};
export const showToast = ()=>{};
export const DISCORD_INVITE_URL = 'https://example.test/discord';
export default {setItem:async(k,v)=>{window.qaStorage[k]=v;},removeItem:async(k)=>{delete window.qaStorage[k];}};
`;
const entry = `import React from 'react';import{createRoot}from'react-dom/client';import Tutorial from './app/(onboarding)/tutorial';import SignIn from './app/sign-in';window.qaRoutes=[];window.qaAuth=[];window.qaStorage={};const q=new URLSearchParams(location.search);createRoot(document.getElementById('root')).render(q.get('screen')==='signin'?<SignIn/>:<Tutorial/>);`;
const mockImports = /^(react-native|expo-router|expo-linear-gradient|expo-haptics|expo-linking|react-native-safe-area-context|@react-native-async-storage\/async-storage)$|\/(context\/(ThemeContext|UserContext)|_lib\/useAuthAlert|utils\/toast|constants\/community)$/;
esbuild.build({stdin:{contents:entry,resolveDir:root,loader:'tsx'},bundle:true,outfile:path.join(out,'app.js'),define:{'process.env.NODE_ENV':'"development"'},plugins:[{
 name:'fixtures',setup(b){
 b.onResolve({filter:mockImports},args=>({path:args.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:mocks,loader:'tsx',resolveDir:root}));
 b.onLoad({filter:/\.(png|webp)$/},args=>{let buf=fs.readFileSync(args.path); if(buf.subarray(0,70).toString().includes('git-lfs')) { const oid=buf.toString().match(/sha256:(\w+)/)[1]; if(!process.env.NOVA_QA_ASSET_ROOT) throw Error('Hydrate image first: '+args.path); buf=fs.readFileSync(path.join(process.env.NOVA_QA_ASSET_ROOT,path.relative(root,args.path))); if(require('node:crypto').createHash('sha256').update(buf).digest('hex')!==oid) throw Error('LFS asset hash mismatch'); }fs.mkdirSync(path.join(out,"images"),{recursive:true}); fs.writeFileSync(path.join(out,"images",path.basename(args.path)),buf); return {contents:'module.exports = {uri:new URL("images/'+path.basename(args.path)+'",location.href).href}',loader:'js'};});
 if(base)b.onLoad({filter:/app\/(sign-in\.tsx|\(onboarding\)\/tutorial\.tsx)$/},args=>({contents:cp.execFileSync('git',['show',base+':'+path.relative(root,args.path)],{cwd:root,encoding:'utf8'}),loader:'tsx',resolveDir:path.dirname(args.path)}));
 }}]}).then(()=>{fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nova entry fixture</title><style>html,body,#root{height:100%;margin:0}body{background:#000}#root{display:flex;flex-direction:column}</style><div id="root"></div><script src="app.js"></script></html>');console.log('Built actual screens with fixture providers:',out,base||'working tree');}).catch(e=>{console.error(e);process.exitCode=1;});
