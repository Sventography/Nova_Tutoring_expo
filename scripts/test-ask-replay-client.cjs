'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
const disk=new Map(),receipts=new Map();let posts=0,ai=0,used=0,gets=0,failWrite=false,lost=false,unsupported=false,holdWrite=null;
const storage={getItem:async k=>disk.get(k)??null,setItem:async(k,v)=>{if(failWrite)throw Error('disk fault');if(holdWrite)await holdWrite;disk.set(k,v);},removeItem:async k=>{disk.delete(k);}};
const jsonResponse=(body,status=200)=>({ok:status<400,status,text:async()=>JSON.stringify(body)});
const transport=async(url,options)=>{
 const match=/\/turns\/([^?]+)\?stage=(.+)$/.exec(url);const token=options.headers.Authorization;
 if(match){gets++;if(unsupported)return jsonResponse({error:'Old server'},404);
   const [,turn,stage]=match;const receipt=receipts.get(token+stage+turn);
   return jsonResponse({...receipt?.body,ok:receipt?.state==='complete',code:receipt?'ASK_TURN_PENDING':'ASK_TURN_NEW',
     ask_replay:{version:1,turn_id:turn,state:receipt?.state??'new',replayed:true}},receipt?.state==='processing'?202:200);
 }
 posts++;const turn=options.headers['X-Nova-Ask-Turn'];assert.match(turn,/^[0-9a-f-]{36}$/);
 const key=token+'ask'+turn;if(!receipts.has(key)){ai++;used++;receipts.set(key,{state:'complete',body:{answer:'Recovered answer'}});}
 if(lost){lost=false;throw Error('HTTP response lost after commit');}
 return jsonResponse({...receipts.get(key).body,ask_replay:{version:1,turn_id:turn,state:'complete',replayed:false}});
};
function load(){const cache=new Map();function local(file){if(cache.has(file))return cache.get(file);const mod={exports:{}};cache.set(file,mod.exports);
 const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
 new Function('require','module','exports','fetch',code)(name=>{
  if(name==='react-native-get-random-values')return {};
  if(name==='@react-native-async-storage/async-storage')return storage;
  if(name.endsWith('/deviceCache'))return {contentCacheOwnerPrefix:owner=>'@nova/content-cache/v1/'+encodeURIComponent(owner)+'/'};
  if(name.endsWith('/withStorageLock'))return local('features/storage/withStorageLock.ts');
  throw Error('Unexpected import '+name);
 },mod,mod.exports,transport);return mod.exports;
 }return local('app/_lib/askReplayClient.ts');}
const request=client=>client.replayAskFetch({base:'https://fixture.invalid',owner:'A',token:'fixture-A',disclosure:'ask-openai-v1',stage:'ask',signature:'same text',question:'Private A',body:()=>JSON.stringify({question:'Private A'})});
async function main(){let client=load();lost=true;await assert.rejects(request(client));assert.equal(ai,1);assert.equal(used,1);
 assert.equal(await client.pendingAskQuestion('A'),'Private A');assert.equal(await client.pendingAskQuestion('B'),null);
 client=load();const result=await request(client);const body=JSON.parse(await result.text());assert.equal(body.answer,'Recovered answer');assert.equal(body.ask_replay.replayed,true);
 assert.equal(posts,1);assert.equal(ai,1);assert.equal(used,1,'fresh-module retry consumes no new allowance');
 for(let i=0;i<8;i++)await request(load());assert.equal(posts,1);assert.equal(used,1);
 const original=body.ask_replay.turn_id;
 receipts.set('Bearer fixture-Aask'+original,{state:'processing'});assert.equal((await request(load())).status,202);assert.equal(posts,1);
 unsupported=true;await assert.rejects(request(load()),/Safe retry/);assert.equal(posts,1,'old backend cannot silently downgrade to unkeyed Ask');unsupported=false;
 await client.clearAskReplayIntents('A');failWrite=true;await assert.rejects(request(load()),/disk fault/);assert.equal(posts,1);failWrite=false;
 const key='@nova/content-cache/v1/A/ask-turn-intent/ask';disk.set(key,'{broken');await assert.rejects(request(load()));assert.equal(posts,1,'corrupt intent must fail closed, not mint a replacement');
 await client.clearAskReplayIntents('A');await request(load());assert.equal(ai,2);assert.equal(used,2);
 const pending=JSON.parse(disk.get(key));await client.acknowledgeAskAnswer('A','wrong');assert.equal(await client.pendingAskQuestion('A'),'Private A');
 await client.acknowledgeAskAnswer('A',pending.turn);assert.equal(await client.pendingAskQuestion('A'),null);
 const controller=new AbortController();controller.abort();const before=gets;await assert.rejects(client.replayAskFetch({base:'https://fixture.invalid',owner:'B',token:'fixture-B',disclosure:'ask-openai-v1',stage:'ask',signature:'x',question:'B',body:()=>'',signal:controller.signal}));assert.equal(gets,before);
 assert.equal(await client.pendingAskQuestion('B'),null);
 let release;holdWrite=new Promise(done=>release=done);const canceled=new AbortController();
 const writing=client.replayAskFetch({base:'https://fixture.invalid',owner:'C',token:'fixture-C',disclosure:'ask-openai-v1',stage:'ask',signature:'new',question:'Private C',body:()=>'',signal:canceled.signal});
 for(let i=0;i<10;i++)await Promise.resolve();canceled.abort();release();await assert.rejects(writing);holdWrite=null;
 assert.equal(await client.pendingAskQuestion('C'),null,'canceled in-flight persistence cannot recreate a deleted draft');
 console.log('PASS client replay: lost committed response, persisted-key restart, 8 retries -> 1 AI call / 1 charge, pending lookup, no legacy downgrade, storage faults, owner isolation and cancellation.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
