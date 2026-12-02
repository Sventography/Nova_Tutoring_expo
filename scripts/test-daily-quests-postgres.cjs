'use strict';
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
const db=new PGlite();
try {
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select null::uuid$$;
create table profiles(id uuid primary key references auth.users,coins bigint,updated_at timestamptz);
grant select,update on profiles to service_role;`);
for(const f of ['staging-wallet-hardening-phase2.sql','staging-wallet-hardening-phase3.sql','staging-daily-quests.sql']) await db.exec(readFileSync(path.join(__dirname,f),'utf8'));
const owner='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002';
await db.exec(`insert into auth.users values('${owner}'),('${other}');insert into profiles(id,coins) values('${owner}',37),('${other}',9);set role service_role;`);
const claim=async(id)=> (await db.query('select nova_daily_quests($1,$2) r',[owner,id])).rows[0].r;
let r=await claim('complete_quiz');assert.equal(r.status,'incomplete');assert.equal(r.balance,37);
await db.exec(`reset role;insert into nova_verified_quiz_attempts(user_id,request_id,topic_id,day_key,expires_at,status,next_step,correct_count) select '${owner}',gen_random_uuid(),'fixture',timezone('America/New_York',now())::date,now()+interval '1 hour','complete',21,20 from generate_series(1,2);set role service_role;`);
r=await claim('complete_quiz');assert.equal(r.status,'applied');const after=r.balance;assert.ok(after>37);assert.equal(after,37+r.coins_awarded);
// First response deliberately discarded; repeat request is a new client/restart.
let retry=await claim('complete_quiz');assert.equal(retry.status,'duplicate');assert.equal(retry.balance,after);assert.equal(retry.coins_awarded,0);
let reopen=await claim(null);assert.equal(reopen.quests[0].claimed,true);assert.equal(reopen.balance,after);
for(const id of ['quiz_correct_10','quiz_score_80','bonus']) assert.equal((await claim(id)).status,'applied');
let final=(await claim(null)).balance;
assert.equal((await claim('bonus')).balance,final);
assert.equal((await db.query('select nova_daily_quests($1,null) r',[other])).rows[0].r.balance,9);
await db.exec('reset role;set role authenticated');
await assert.rejects(()=>db.query('select nova_daily_quests($1,null)',[owner]),/permission denied/);
await assert.rejects(()=>db.query('select * from nova_daily_quest_claims'),/permission denied/);
await db.exec('reset role');
assert.equal((await db.query('select count(*)::int n from transactions')).rows[0].n,4);
await db.exec(`insert into purchases(user_id,item_id,source) values('${other}','companion:aetherwyrm','verified_reward');insert into nova_verified_quiz_attempts(user_id,request_id,topic_id,day_key,expires_at,status,next_step,correct_count) select '${other}',gen_random_uuid(),'fixture',timezone('America/New_York',now())::date,now()+interval '1 hour','complete',21,20 from generate_series(1,2);set role service_role;`);
const boosted=(await db.query('select nova_daily_quests($1,$2) r',[other,'complete_quiz'])).rows[0].r;
assert.equal(boosted.coins_awarded,Math.round(r.quests[0].rewardCoins*1.2));
assert.equal(boosted.balance,9+boosted.coins_awarded);assert.equal(boosted.bonusRewardCoins,48);
console.log(`PASS Daily Quests: incomplete 37→37; complete 37→${after}; lost-response retry/reopen ${after}→${after}; all quests+bonus ${final}; isolation and access denied.`);
}finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
