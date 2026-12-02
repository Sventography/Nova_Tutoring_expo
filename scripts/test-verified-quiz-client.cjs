'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const code = ts.transpileModule(fs.readFileSync('features/quiz/verifiedQuiz.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const exportsObj = {}; vm.runInNewContext(code,{exports:exportsObj, Error, Set, Number, JSON});
const {createVerifiedQuiz, parseQuizState, parseAnswer} = exportsObj;
const owner='11111111-1111-4111-8111-111111111111';
const request='22222222-2222-4222-8222-222222222222';
const attempt='33333333-3333-4333-8333-333333333333';
const question='44444444-4444-4444-8444-444444444444';
const state={status:'question',attempt_id:attempt,question_id:question,topic_id:'math',step:1,total:20,correct_count:0,prompt:'One plus one?',choices:['1','2','3','4']};
const complete={status:'complete',attempt_id:attempt,correct_count:20,total:20};
async function run(){
 const disk=new Map();const calls=[];let current=true, firstAnswer=true, credits=0;
 const store={getItem:async k=>disk.get(k)||null,setItem:async(k,v)=>disk.set(k,v),removeItem:async k=>disk.delete(k)};
 const send=async(path,body)=>{ calls.push([path,JSON.parse(JSON.stringify(body))]);
   if(path==='start') {assert.equal(JSON.parse([...disk.values()][0]).request,request);return state;}
   if(path==='current') return complete;
   if(path==='answer') { assert.equal(JSON.parse([...disk.values()][0]).pending.choice,2);
     if(firstAnswer){firstAnswer=false;credits+=5;throw Error('lost response');}
     return {status:'duplicate',correct:true,coins_awarded:0,balance:105,next:complete};}
 };
 const make=()=>createVerifiedQuiz({owner,store,newId:()=>request,current:()=>current,request:send});
 let quiz=make(); assert.equal((await quiz.resume('math')).state.question_id,question);
 await assert.rejects(quiz.answer(state,2),/lost response/);
 assert.equal(credits,5);
 quiz=make();const resumed=await quiz.resume('math');
 assert.equal(resumed.state.status,'complete'); assert.equal(resumed.receipt.balance,105);assert.equal(credits,5);
 assert.deepEqual(calls.filter(c=>c[0]==='answer')[0][1],calls.filter(c=>c[0]==='answer')[1][1]);
 assert.equal((await make().resume('math')).state.status,'complete','reopening retrieves committed progress');
 const other=createVerifiedQuiz({owner:'other',store,newId:()=>request,current:()=>true,request:async()=>state});
 await other.resume('math'); assert.equal(disk.size,2,'owner checkpoints are isolated');
 current=false;await assert.rejects(quiz.resume('math'),/account changed/);
 assert.throws(()=>parseQuizState({...state,choices:['1','1','2','3']}));
 assert.throws(()=>parseAnswer({status:'duplicate',correct:true,coins_awarded:5,balance:105,next:complete}));
 assert.throws(()=>parseAnswer({status:'answered',correct:false,coins_awarded:5,balance:105,next:complete}));
 assert.throws(()=>parseAnswer({status:'answered',correct:true,coins_awarded:5,balance:-1,next:complete}));
 console.log('PASS: verified quiz checkpoints, lost-response replay (100 -> 105 once), reopen, account isolation and invalid receipts');
}
run().catch(e=>{console.error(e);process.exitCode=1});
