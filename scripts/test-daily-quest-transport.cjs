'use strict';
const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm'),assert=require('node:assert/strict');
const out={},env={},requests=[];
const fixture={status:'status',dateKey:'2026-12-02',coins_awarded:0,balance:57,bonusClaimed:false,bonusRewardCoins:40,quests:['complete_quiz','quiz_correct_10','quiz_score_80'].map(id=>({id,target:1,rewardCoins:20,progress:1,claimed:true}))};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/_lib/dailyQuestClient.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:out,process:{env},URL,Date,AbortController,setTimeout,clearTimeout,fetch:async(url,init)=>{requests.push({url,init});return {ok:true,json:async()=>fixture}}});
(async()=>{
await out.fetchDailyQuests('synthetic','complete_quiz');
assert.equal(requests[0].url,'https://nove-tutoring-backend.onrender.com/api/wallet/daily-quests');
assert.equal(requests[0].init.headers.Authorization,'Bearer synthetic');assert.equal(requests[0].init.redirect,'error');assert.equal(requests[0].init.credentials,'omit');
assert.equal(requests[0].init.body,JSON.stringify({claim:'complete_quiz'}));
env.EXPO_PUBLIC_BACKEND_URL='http://example.test';await assert.rejects(()=>out.fetchDailyQuests('synthetic'));
for(const patch of [{status:'unknown'},{balance:NaN},{coins_awarded:10},{quests:[]},{bonusClaimed:1},{dateKey:'2026-02-30'},{quests:[fixture.quests[0],fixture.quests[0],fixture.quests[0]]}])assert.throws(()=>out.parseDailyQuestReply({...fixture,...patch}));
console.log('PASS canonical backend, protected transport, claim payload and malformed receipt rejection.');
})().catch(e=>{console.error(e);process.exitCode=1});
