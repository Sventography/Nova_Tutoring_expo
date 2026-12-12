'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const owner = '00000000-0000-4000-8000-000000000001';
const peer = '00000000-0000-4000-8000-000000000002';

async function check() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.jwt() returns jsonb language sql stable as $$
        select nullif(current_setting('request.jwt.claims', true), '')::jsonb
      $$;
      create function auth.uid() returns uuid language sql stable as $$
        select (auth.jwt()->>'sub')::uuid
      $$;
      grant usage on schema auth to anon, authenticated, service_role;
      grant execute on all functions in schema auth to anon, authenticated, service_role;
      create table profiles(id uuid primary key, coins bigint not null default 0, purchases jsonb not null default '{}'::jsonb);
      create table nova_ai_consents(user_id uuid);
      create table ai_memory_summaries(user_id uuid);
      create table ask_messages(user_id uuid);
      create table transactions(user_id uuid);
      create table economy_streak_state(user_id uuid primary key references profiles(id), axolotl_last_used date);
      insert into profiles(id, coins, purchases) values
        ('${owner}', 1000, '{"companion:nova_bunny":true,"companion:chrono_fox":true}'),
        ('${peer}', 50, '{}');
      insert into nova_ai_consents values ('${owner}'), ('${peer}');
      insert into ask_messages values ('${owner}'), ('${peer}');
      insert into ai_memory_summaries values ('${owner}'), ('${peer}');
      insert into transactions values ('${owner}'), ('${peer}');
      insert into economy_streak_state(user_id, axolotl_last_used) values ('${owner}', null);
      grant select, update, delete on profiles, nova_ai_consents, ai_memory_summaries, ask_messages, transactions to service_role;
      grant select, delete on economy_streak_state to service_role;
    `);
    const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261209040000_companion_interactions.sql'), 'utf8');
    await db.exec(sql);

    await db.exec(`grant select, update on profiles to authenticated`);
    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${owner}","role":"authenticated"}', false); set role authenticated`);
    await assert.rejects(db.query(`update profiles set companion_hint_tokens = 1 where id = $1`, [owner]), /server-owned/);
    await db.exec('reset role');
    assert.equal(Number((await db.query(`select companion_hint_tokens as tokens from profiles where id = $1`, [owner])).rows[0].tokens), 0);
    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${owner}","role":"authenticated"}', false); set role authenticated`);
    await assert.rejects(db.query(`select public.nova_companion_claim_hint($1, 'best_friend')`, [owner]), /permission denied/);
    await assert.rejects(db.query(`insert into companion_friendship(user_id, companion_id, points) values ($1, 'companion:nova_bunny', 120)`, [owner]), /permission denied|row-level security/);
    await db.exec('reset role');

    await db.exec('set role service_role');
    let bond = await db.query(`select public.nova_record_companion_bond($1, 'companion:hearts', 'tap') as result`, [owner]);
    assert.equal(bond.rows[0].result.status, 'not_owned');
    assert.equal(bond.rows[0].result.points, 0);
    bond = await db.query(`select public.nova_record_companion_bond($1, 'companion:nova_bunny', 'pet') as result`, [owner]);
    assert.equal(bond.rows[0].result.status, 'applied');
    assert.equal(bond.rows[0].result.awarded, 3);
    const forged = await db.query(`select public.nova_companion_claim_hint($1, 'best_friend') as result`, [owner]);
    assert.equal(forged.rows[0].result.status, 'ineligible');
    assert.equal(forged.rows[0].result.tokens, 0);
    await db.exec(`update companion_friendship set points = 75 where user_id = '${owner}'`);
    const granted = await db.query(`select public.nova_companion_claim_hint($1, 'best_friend') as result`, [owner]);
    assert.equal(granted.rows[0].result.status, 'granted');
    assert.equal(granted.rows[0].result.tokens, 1);
    const again = await db.query(`select public.nova_companion_claim_hint($1, 'legendary_quest') as result`, [owner]);
    assert.equal(again.rows[0].result.tokens, 1, 'a second claim cannot stack tokens');
    const spent = await db.query(`select public.nova_companion_spend_hint($1, 'riddle') as result`, [owner]);
    assert.equal(spent.rows[0].result.status, 'spent');
    assert.equal(spent.rows[0].result.hint.includes('SECRET-ANSWER'), false);
    assert.match(spent.rows[0].result.hint, /does not contain the answer/);
    const empty = await db.query(`select public.nova_companion_spend_hint($1, 'quiz') as result`, [owner]);
    assert.equal(empty.rows[0].result.status, 'insufficient');
    assert.equal(empty.rows[0].result.hint, '');
    const refill = await db.query(`select public.nova_companion_claim_hint($1, 'legendary_quest') as result`, [owner]);
    assert.equal(refill.rows[0].result.status, 'spent');
    assert.equal(refill.rows[0].result.tokens, 0);

    const bought = await db.query(`select public.nova_buy_companion_cosmetic($1, 'cosmetic:aurora-burst') as result`, [owner]);
    assert.equal(bought.rows[0].result.status, 'applied');
    assert.equal(bought.rows[0].result.balance, 750);
    const owned = await db.query(`select public.nova_buy_companion_cosmetic($1, 'cosmetic:aurora-burst') as result`, [owner]);
    assert.equal(owned.rows[0].result.status, 'owned');
    assert.equal(owned.rows[0].result.balance, 750);
    const poor = await db.query(`select public.nova_buy_companion_cosmetic($1, 'cosmetic:satellite-banner') as result`, [peer]);
    assert.equal(poor.rows[0].result.status, 'insufficient');
    assert.equal(poor.rows[0].result.balance, 50);
    const prices = await db.query(`select coins from profiles where id = $1`, [peer]);
    assert.equal(prices.rows[0].coins, 50);
    const blocked = await db.query(`select public.nova_buy_companion_cosmetic($1, 'companion:aetherwyrm') as result`, [owner]);
    assert.equal(blocked.rows[0].result.status, 'unavailable');
    assert.equal((await db.query(`select coins from profiles where id = $1`, [owner])).rows[0].coins, 750);

    await db.exec('reset role');
    await db.exec(`update profiles set purchases = purchases || '{"axolotl_oracle":true}' where id = '${owner}'`);
    await db.exec(`update economy_streak_state set axolotl_last_used = null where user_id = '${owner}'`);
    let shield = await db.query(`select companion_shield_charges as charges from profiles where id = $1`, [owner]);
    assert.equal(shield.rows[0].charges, 1);
    await db.exec(`update economy_streak_state set axolotl_last_used = date '2026-12-01' where user_id = '${owner}'`);
    shield = await db.query(`select companion_shield_charges as charges from profiles where id = $1`, [owner]);
    assert.equal(shield.rows[0].charges, 0);

    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${owner}"}', false); set role authenticated`);
    const visible = await db.query('select companion_id from companion_friendship');
    assert.deepEqual(visible.rows.map((row) => row.companion_id), ['companion:nova_bunny']);
    await db.exec('reset role');
    await db.query(`insert into companion_friendship(user_id, companion_id, points) values ($1, 'companion:hearts', 4)`, [peer]);
    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${owner}"}', false); set role authenticated`);
    const still = await db.query('select count(*)::int as n from companion_friendship');
    assert.equal(still.rows[0].n, 1, 'friendship rows of another account stay hidden');
    await db.exec('reset role');
    await db.query('delete from economy_streak_state where user_id = $1', [owner]);
    await db.exec('set role service_role');
    assert.equal((await db.query(`select public.nova_erase_account_data($1) as erased`, [owner])).rows[0].erased, true);
    assert.equal((await db.query('select count(*)::int as n from companion_friendship where user_id = $1', [owner])).rows[0].n, 0);
    assert.equal((await db.query('select count(*)::int as n from profiles where id = $1', [owner])).rows[0].n, 0);
    assert.equal((await db.query('select count(*)::int as n from companion_friendship where user_id = $1', [peer])).rows[0].n, 1);
    assert.equal((await db.query('select count(*)::int as n from ask_messages where user_id = $1', [peer])).rows[0].n, 1);
    console.log('PASS companion bond, hint, cosmetic price, shield column, RLS, and erasure');
  } finally {
    await db.close();
  }
}

check().catch((error) => { console.error(error); process.exitCode = 1; });
