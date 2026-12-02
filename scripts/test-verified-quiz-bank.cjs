'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
(async()=>{
 const db=new PGlite();
 try {
 await db.exec(`create role anon; create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);create function auth.jwt() returns jsonb language sql stable as $$select null::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
 grant usage on schema auth to authenticated,service_role;
 create table profiles(id uuid primary key references auth.users,username text,coins bigint,updated_at timestamptz,purchases jsonb);
 grant select,update on profiles to service_role;`);
 for(const p of ['staging-wallet-hardening-phase2.sql','staging-wallet-hardening-phase3.sql','verified-quiz-bank.sql'])await db.exec(fs.readFileSync('scripts/'+p,'utf8'));
 const topics=require('../app/_lib/topics-data.json').topics;
 const counts=(await db.query('select topic_id,count(*)::int n from nova_verified_quiz_bank where enabled group by topic_id')).rows;
 assert.equal(counts.length,topics.length);assert.ok(counts.every(r=>r.n>=20));
 const owner='11111111-1111-4111-8111-111111111111';
 await db.exec(`insert into auth.users values('${owner}'); insert into profiles(id,coins)values('${owner}',100);set role service_role;`);
 const start=(await db.query('select nova_begin_verified_quiz($1,$2,$3) as r',[owner,topics[0].id,'22222222-2222-4222-8222-222222222222'])).rows[0].r;
 assert.equal(start.status,'question');assert.equal(start.correct_count,0);assert.equal(start.total,20);
 assert.equal(start.correct_index,undefined); assert.equal(start.bank_id,undefined);
 await db.exec('reset role;set role authenticated;');
 await assert.rejects(db.query('select * from nova_verified_quiz_bank'),/permission denied/);
 console.log(`PASS: ${topics.length} official topics/${counts.reduce((n,r)=>n+r.n,0)} questions support server quiz; answer keys remain private`);
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
