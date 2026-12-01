'use strict';
const { PGlite } = require('@electric-sql/pglite');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

async function run() {
  const db = new PGlite();
  const owner = '00000000-0000-4000-8000-000000000001';
  const migrations = join(__dirname, '../supabase/migrations');
  const apply = name => db.exec(readFileSync(join(migrations, name), 'utf8'));
  const discover = readdirSync(migrations).filter(name => /discovery.*\.sql$/.test(name)).sort();
  async function assertNoLessonCredit() {
    for (const role of ['anon', 'authenticated']) {
      await db.exec('reset role; set role ' + role);
      for (const [sql, args] of [
        ['select * from nova_mark_discovery_streak(current_date)', []],
        ['select * from nova_claim_discovery_streak($1::uuid)', [owner]],
      ]) {
        await assert.rejects(db.query(sql, args), err => err.code === '42883', role + ': lesson rewards must be absent');
      }
    }
    await db.exec('reset role');
    assert.deepEqual((await db.query('select coins::int from profiles')).rows, [{coins: 37}]);
    assert.deepEqual((await db.query('select event_key,actual_coins from economy_reward_events')).rows,
      [{event_key: 'old-discovery-receipt', actual_coins: 5}]);
  }
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      create table public.profiles(id uuid primary key references auth.users, coins bigint,
        purchases jsonb default '{}', updated_at timestamptz);
    `);
    await apply('20260818_server_quiz_economy.sql');
    await db.query('insert into auth.users values($1)', [owner]);
    await db.query('insert into profiles(id,coins) values($1,37)', [owner]);
    await db.query("insert into economy_reward_events(user_id,event_key,source,actual_coins) values($1,'old-discovery-receipt','discovery_streak',5)", [owner]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
    for (const name of discover) await apply(name);
    await assertNoLessonCredit();
    assert.equal((await db.query("select to_regclass('public.discovery_engagement')::text as t")).rows[0].t, null,
      'a fresh install must not create cloud lesson tracking');
    // Rehearse a machine that installed the withdrawn branch. Use inert functions and historical data.
    await db.exec(`
      create function public.nova_mark_discovery_streak(date) returns void language sql as 'select';
      create function public.nova_claim_discovery_streak(uuid) returns void language sql as 'select';
      create table discovery_engagement(user_id uuid, streak_count integer);
    `);
    await db.query('insert into discovery_engagement values($1,3)', [owner]);
    await apply('20261201060000_retire_discovery_rewards.sql');
    await apply('20261201060000_retire_discovery_rewards.sql');
    await assertNoLessonCredit();
    assert.deepEqual((await db.query('select streak_count from discovery_engagement')).rows, [{streak_count: 3}]);
    await db.exec('set role authenticated');
    const quiz = await db.query("select awarded,coins_awarded from nova_claim_quiz_reward('algebra','correct','quiz-control')");
    assert.equal(quiz.rows[0].awarded, true);
    assert.ok(quiz.rows[0].coins_awarded > 0, 'the separate existing quiz economy still grants a correct answer');
    await db.exec('reset role');
    assert.equal((await db.query('select coins::int from profiles')).rows[0].coins, 37 + quiz.rows[0].coins_awarded);
    console.log('PASS retired lesson RPCs on fresh and previously installed schemas, preserved receipts/balance, separate quiz award.');
  } finally { await db.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
