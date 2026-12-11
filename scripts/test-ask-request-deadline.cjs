'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../app/_lib/askRequest.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const timers=new Map();let next=0;
const mod={exports:{}};
new Function('module','exports','setTimeout','clearTimeout',code)(mod,mod.exports,(fn)=>{timers.set(++next,fn);return next;},id=>timers.delete(id));
const {AskTurnGate,AskRequestTimeout,withAskDeadline}=mod.exports;
async function main(){
 const gate=new AskTurnGate(),turn=gate.begin();assert.ok(turn);assert.equal(gate.begin(),null);
 let signal;const timeout=withAskDeadline(turn.signal,10,s=>{signal=s;return new Promise(()=>{});});
 await Promise.resolve();[...timers.values()][0]();await assert.rejects(timeout,AskRequestTimeout);
 assert.equal(signal.aborted,true);assert.equal(timers.size,0);gate.finish(turn);
 const newer=gate.begin();gate.finish(turn);assert.equal(gate.owns(newer),true,'a stale finally cannot unlock the next turn');
 let work=0;const stopped=withAskDeadline(newer.signal,10,async()=>{work++;});gate.cancel();await assert.rejects(stopped);
 assert.equal(work,0,'cancel before the next microtask must never dispatch');assert.equal(timers.size,0);
 const last=gate.begin();const success=await withAskDeadline(last.signal,10,async()=>42);
 assert.equal(success,42);assert.equal(timers.size,0);gate.finish(last);
 console.log('PASS: deadlines settle non-aborting transports, clear timers, block dispatch after cancellation, and preserve newer locks.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
