'use strict';
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

async function run() {
  const db = new PGlite();
  const buyer = '00000000-0000-4000-8000-000000000001';
  const second = '00000000-0000-4000-8000-000000000002';
  const noProfile = '00000000-0000-4000-8000-000000000003';
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.jwt() returns jsonb language sql stable as $$
        select nullif(current_setting('request.jwt.claims', true), '')::jsonb
      $$;
      create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
      grant usage on schema auth to authenticated;
      create table public.profiles(id uuid primary key references auth.users, coins bigint, updated_at timestamptz);
    `);
    const migration = name => db.exec(readFileSync(join(__dirname, '../supabase/migrations', name), 'utf8'));
    await migration('20260818_server_quiz_economy.sql');
    await migration('20261129160000_discovery_streak.sql');
    await db.query('insert into auth.users values($1),($2),($3)', [buyer,second,noProfile]);
    await db.query('insert into profiles(id,coins) values($1,37),($2,11)', [buyer,second]);
    // Existing v1 streak and balance survive installation of the correction.
    await db.query("insert into discovery_engagement(user_id,streak_count,last_local_date) values($1,3,timezone('America/New_York', now())::date - 1)",[buyer]);
    await migration('20261201010000_confirm_discovery_awards.sql');
    async function session(user, anonymous = false) {
      await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({sub:user,is_anonymous:anonymous})]);
    }
    const claim = async id => (await db.query('select * from nova_claim_discovery_streak($1)',[id])).rows[0];
    const oldClaim = async offset => (await db.query(
      "select * from nova_mark_discovery_streak(timezone('America/New_York',now())::date+$1::int)",[offset]
    )).rows[0];
    await session(buyer);
    const first = await claim(buyer);
    assert.equal(first.awarded,true);
    assert.equal(first.streak_count,4);
    assert.equal(first.coins_awarded,5);
    // Losing the first reply and retrying from another device or an old client is one award.
    for (const receipt of [await claim(buyer), await oldClaim(-1), await oldClaim(1)]) {
      assert.equal(receipt.awarded,false);
      assert.equal(receipt.coins_awarded,0);
      assert.equal(receipt.streak_count,4);
      assert.deepEqual(receipt.last_local_date, first.last_local_date);
    }
    await assert.rejects(claim(second), /Registered account required/);
    await session(second,true);
    await assert.rejects(claim(second), /Registered account required/);
    await session(noProfile);
    await assert.rejects(claim(noProfile), /Wallet profile required/);
    await db.exec('reset role; set role anon');
    await assert.rejects(claim(buyer), /permission denied/);
    await db.exec('reset role');
    assert.deepEqual((await db.query('select coins::int from profiles order by id')).rows,[{coins:42},{coins:11}]);
    assert.deepEqual((await db.query('select actual_coins from economy_reward_events')).rows,[{actual_coins:5}]);
    assert.equal((await db.query('select count(*)::int n from discovery_engagement')).rows[0].n,1);
    console.log('PASS Discovery migration, server reward day, v1 compatibility, replay, owner isolation and rollback.');
  } finally { await db.close(); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
