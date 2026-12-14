"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");

const owner = "00000000-0000-4000-8000-000000000001";

function resultOf(row) {
  const value = row.result;
  return typeof value === "string" ? JSON.parse(value) : value;
}

async function call(db, sql, params) {
  const row = (await db.query(sql, params)).rows[0];
  return resultOf(row);
}

async function check() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create table public.profiles (
      id uuid primary key references auth.users (id),
      coins bigint not null default 0,
      purchases jsonb not null default '{}'::jsonb,
      ask_memory_limit integer,
      ask_memory_tier text,
      updated_at timestamptz
    );
    create table public.purchases (
      user_id uuid not null,
      item_id text not null,
      source text not null,
      primary key (user_id, item_id)
    );
    insert into auth.users (id) values ('${owner}');
    insert into public.profiles (id) values ('${owner}');
  `);
  const sql = fs.readFileSync(
    path.join(__dirname, "../supabase/migrations/20261213190000_apple_one_time_purchases.sql"),
    "utf8"
  );
  await db.exec(sql);

  const untouched = await db.query(
    `update public.profiles set coins = coins + 40 where id = $1 returning coins`,
    [owner]
  );
  assert.equal(Number(untouched.rows[0].coins), 40);
  await db.query(`update public.profiles set coins = 0 where id = $1`, [owner]);

  const pack = await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '1001', '1001', 'coins_5000', 'production', 'consumable',
      5000, '{}', null, null
    ) as result`,
    [owner]
  );
  assert.equal(pack.status, "granted");
  assert.equal(Number(pack.coins), 5000);
  await db.query(`update public.profiles set coins = 1200 where id = $1`, [owner]);

  const refund = await call(
    db,
    `select public.nova_apply_apple_one_time_revocation(
      '1001', true, '2026-01-02T00:00:00Z'
    ) as result`,
    []
  );
  assert.equal(refund.status, "revoked");
  assert.equal(Number(refund.balance), 0);
  assert.equal(Number(refund.coin_debt), 3800);

  const next = await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '1002', '1002', 'coins_1000', 'production', 'consumable',
      1000, '{}', null, null
    ) as result`,
    [owner]
  );
  assert.equal(next.status, "granted");
  assert.equal(Number(next.coins), 0);
  assert.equal(Number(next.debt_paid), 1000);
  assert.equal(Number(next.balance), 0);
  const debt = await db.query(
    `select coin_debt from public.apple_one_time_transactions where transaction_id = '1001'`
  );
  assert.equal(Number(debt.rows[0].coin_debt), 2800);
  const earned = await db.query(
    `update public.profiles set coins = coins + 800 where id = $1 returning coins`,
    [owner]
  );
  assert.equal(Number(earned.rows[0].coins), 0);
  const afterEarn = await db.query(
    `select coin_debt from public.apple_one_time_transactions where transaction_id = '1001'`
  );
  assert.equal(Number(afterEarn.rows[0].coin_debt), 2000);

  const theme = await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '2001', '2001', 'theme_neon', 'production', 'non_consumable',
      0, '{theme_neon}', null, null
    ) as result`,
    [owner]
  );
  assert.equal(theme.status, "granted");
  await call(
    db,
    `select public.nova_apply_apple_one_time_revocation(
      '2001', true, '2026-02-01T00:00:00Z'
    ) as result`,
    []
  );
  const again = await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '2001', '2001', 'theme_neon', 'production', 'non_consumable',
      0, '{theme_neon}', null, null
    ) as result`,
    [owner]
  );
  assert.equal(again.status, "restored");
  assert.notEqual(again.status, "replay");
  const ownedTheme = await db.query(
    `select item_id from public.purchases where user_id = $1 and item_id = 'theme_neon'`,
    [owner]
  );
  assert.equal(ownedTheme.rows.length, 1);

  await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '3001', '3001', 'theme_neon', 'sandbox', 'non_consumable',
      0, '{theme_neon}', null, null
    ) as result`,
    [owner]
  );
  await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '3002', '3002', 'bundle_neon', 'sandbox', 'non_consumable',
      0, '{theme_neon,cursor_orb}', null, null
    ) as result`,
    [owner]
  );
  const bundleRefund = await call(
    db,
    `select public.nova_apply_apple_one_time_revocation(
      '3002', true, '2026-03-01T00:00:00Z'
    ) as result`,
    []
  );
  assert.equal(bundleRefund.status, "revoked");
  const kept = await db.query(
    `select item_id from public.purchases where user_id = $1 and item_id in ('theme_neon', 'cursor_orb') order by item_id`,
    [owner]
  );
  assert.deepEqual(kept.rows.map((row) => row.item_id), ["theme_neon"]);

  await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '4001', '4001', 'coins_1000', 'production', 'consumable',
      1000, '{}', null, null
    ) as result`,
    [owner]
  );
  await call(
    db,
    `select public.nova_apply_apple_one_time_revocation(
      '4001', true, '2026-04-02T00:00:00Z'
    ) as result`,
    []
  );
  const reversed = await call(
    db,
    `select public.nova_apply_apple_one_time_revocation(
      '4001', false, '2026-04-03T00:00:00Z'
    ) as result`,
    []
  );
  assert.equal(reversed.status, "restored");
  const stale = await call(
    db,
    `select public.nova_apply_apple_one_time_revocation(
      '4001', true, '2026-04-02T00:00:00Z'
    ) as result`,
    []
  );
  assert.equal(stale.status, "stale");
  const stillActive = await db.query(
    `select revoked_at from public.apple_one_time_transactions where transaction_id = '4001'`
  );
  assert.equal(stillActive.rows[0].revoked_at, null);

  await db.query(`update public.apple_one_time_transactions set coin_debt = 0`);
  await db.query(`update public.profiles set coins = 0 where id = $1`, [owner]);
  await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '7001', '7001', 'coins_1000', 'production', 'consumable',
      1000, '{}', null, null
    ) as result`,
    [owner]
  );
  await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '7002', '7002', 'coins_1000', 'production', 'consumable',
      1000, '{}', null, null
    ) as result`,
    [owner]
  );
  await db.query(`update public.profiles set coins = 0 where id = $1`, [owner]);
  await call(
    db,
    `select public.nova_apply_apple_one_time_revocation('7001', true, '2026-05-01T00:00:00Z') as result`,
    []
  );
  await call(
    db,
    `select public.nova_apply_apple_one_time_revocation('7002', true, '2026-05-02T00:00:00Z') as result`,
    []
  );
  await db.query(`update public.profiles set coins = coins + 60 where id = $1`, [owner]);
  const oldest = await db.query(
    `select transaction_id, coin_debt from public.apple_one_time_transactions
     where transaction_id in ('7001', '7002') order by transaction_id`
  );
  const debtById = Object.fromEntries(oldest.rows.map((row) => [row.transaction_id, Number(row.coin_debt)]));
  assert.equal(debtById["7001"], 940);
  assert.equal(debtById["7002"], 1000);
  await db.query(`update public.apple_one_time_transactions set coin_debt = 0`);
  await db.query(`update public.profiles set coins = 80 where id = $1`, [owner]);
  const spent = await db.query(
    `update public.profiles set coins = coins - 30 where id = $1 returning coins`,
    [owner]
  );
  assert.equal(Number(spent.rows[0].coins), 50);

  await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '8001', '8001', 'theme_starry', 'production', 'non_consumable',
      0, '{theme_starry}', null, null
    ) as result`,
    [owner]
  );
  await call(
    db,
    `select public.nova_apply_apple_one_time_revocation('8001', true, '2026-06-01T00:00:00Z') as result`,
    []
  );
  const relinked = await call(
    db,
    `select public.nova_grant_apple_one_time_purchase(
      $1, '8002', '8001', 'theme_starry', 'production', 'non_consumable',
      0, '{theme_starry}', null, null
    ) as result`,
    [owner]
  );
  assert.equal(relinked.status, "restored");
  const starry = await db.query(
    `select item_id from public.purchases where user_id = $1 and item_id = 'theme_starry'`,
    [owner]
  );
  assert.equal(starry.rows.length, 1);

  const unsigned = await call(
    db,
    `select public.nova_apply_apple_one_time_revocation('8001', true, null) as result`,
    []
  );
  assert.equal(unsigned.status, "stale");
  const legacy = await call(
    db,
    `select public.nova_apply_apple_one_time_revocation('8001', true) as result`,
    []
  );
  assert.equal(legacy.status, "stale");
  const stillRestored = await db.query(
    `select revoked_at from public.apple_one_time_transactions where transaction_id = '8001'`
  );
  assert.equal(stillRestored.rows[0].revoked_at, null);
  const missingProduct = await call(
    db,
    `select public.nova_apply_apple_one_time_revocation(
      '8002', true, '2026-07-01T00:00:00Z', false, '8001', null
    ) as result`,
    []
  );
  assert.equal(missingProduct.status, "missing");
  const untouchedOriginal = await db.query(
    `select revoked_at from public.apple_one_time_transactions where transaction_id = '8001'`
  );
  assert.equal(untouchedOriginal.rows[0].revoked_at, null);
  const refundNewId = await call(
    db,
    `select public.nova_apply_apple_one_time_revocation(
      '8002', true, '2026-07-01T00:00:00Z', false, '8001', 'theme_starry'
    ) as result`,
    []
  );
  assert.equal(refundNewId.status, "revoked");
  const originalRow = await db.query(
    `select revoked_at from public.apple_one_time_transactions where transaction_id = '8001'`
  );
  assert.notEqual(originalRow.rows[0].revoked_at, null);
  await db.close();
  await checkQuizRewardReporting();

  console.log("PASS: one-time Apple purchases collect debt, keep order, and restore grants.");
}

async function checkQuizRewardReporting() {
  const db = new PGlite();
  const migrations = path.join(__dirname, "../supabase/migrations");
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    create table public.profiles (
      id uuid primary key references auth.users (id),
      coins bigint not null default 0,
      purchases jsonb not null default '{}'::jsonb,
      updated_at timestamptz
    );
  `);
  await db.exec(fs.readFileSync(path.join(migrations, "20260818_server_quiz_economy.sql"), "utf8"));
  await db.exec(`
    create function public.nova_mark_daily_streak(p_event_key text)
    returns table (
      awarded boolean,
      reason text,
      day_key date,
      streak_days integer,
      best_streak integer,
      last_day date,
      shield_used boolean,
      base_coins integer,
      specialist_bonus integer,
      aetherwyrm_bonus integer,
      coins_awarded integer,
      next_base_coins integer,
      next_coins integer,
      has_axolotl boolean,
      has_celestra boolean,
      has_aetherwyrm boolean
    )
    language plpgsql
    security definer
    set search_path = ''
    as $streak$
    begin
      update public.profiles
      set coins = coalesce(coins, 0) + 8
      where id = auth.uid();
      return query select
        true, 'awarded'::text, current_date, 1, 1, current_date, false,
        5, 0, 0, 8, 5, 5, false, false, false;
    end;
    $streak$;
  `);
  await db.exec(`
    create table public.transactions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid,
      event_key text,
      kind text,
      amount bigint,
      balance_after bigint
    );
    create function public.nova_wallet_record(uuid, text, text, bigint)
    returns jsonb language sql as $$ select '{}'::jsonb $$;
    create function public.nova_complete_archive(p_user_id uuid)
    returns text language plpgsql security invoker set search_path = '' as $$
    begin
      update public.profiles set coins = coalesce(coins, 0) + 10 where id = p_user_id;
      return 'awarded';
    end;
    $$;
  `);
  await db.exec(fs.readFileSync(path.join(migrations, "20261213190000_apple_one_time_purchases.sql"), "utf8"));
  await db.query(`insert into auth.users (id) values ($1)`, [owner]);
  await db.query(`insert into public.profiles (id, coins) values ($1, 10)`, [owner]);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [owner]);
  await db.exec(`set role authenticated`);
  const plain = await db.query(
    `select awarded, coins_awarded, debt_paid
     from public.nova_claim_quiz_reward('algebra', 'correct', 'quiz-plain')`
  );
  assert.equal(plain.rows[0].awarded, true);
  assert.equal(Number(plain.rows[0].coins_awarded), 5);
  assert.equal(Number(plain.rows[0].debt_paid), 0);
  await db.exec(`reset role`);
  const afterPlain = await db.query(`select coins from public.profiles where id = $1`, [owner]);
  assert.equal(Number(afterPlain.rows[0].coins), 15);

  await db.query(
    `insert into public.apple_one_time_transactions (
      transaction_id, original_transaction_id, user_id, product_id,
      environment, kind, coins, coin_debt
    ) values ('9001', '9001', $1, 'coins_1000', 'production', 'consumable', 1000, 3)`,
    [owner]
  );
  await db.exec(`set role authenticated`);
  const skimmed = await db.query(
    `select awarded, coins_awarded, debt_paid
     from public.nova_claim_quiz_reward('algebra', 'correct', 'quiz-debt')`
  );
  assert.equal(skimmed.rows[0].awarded, true);
  assert.equal(Number(skimmed.rows[0].coins_awarded), 2);
  assert.equal(Number(skimmed.rows[0].debt_paid), 3);
  await db.exec(`reset role`);
  const afterDebt = await db.query(`select coins from public.profiles where id = $1`, [owner]);
  assert.equal(Number(afterDebt.rows[0].coins), 17);

  await db.query(
    `update public.apple_one_time_transactions set coin_debt = 8 where transaction_id = '9001'`
  );
  await db.exec(`set role authenticated`);
  const streak = await db.query(
    `select awarded, coins_awarded, debt_paid
     from public.nova_mark_daily_streak('streak:test')`
  );
  assert.equal(streak.rows[0].awarded, true);
  assert.equal(Number(streak.rows[0].coins_awarded), 0);
  assert.equal(Number(streak.rows[0].debt_paid), 8);
  await db.exec(`reset role`);
  const afterStreak = await db.query(`select coins from public.profiles where id = $1`, [owner]);
  assert.equal(Number(afterStreak.rows[0].coins), 17);

  await db.query(
    `update public.apple_one_time_transactions set coin_debt = 4 where transaction_id = '9001'`
  );
  const recorded = await call(
    db,
    `select public.nova_wallet_record($1, 'earn:test', 'verified_reward', 10) as result`,
    [owner]
  );
  assert.equal(Number(recorded.debt_paid), 4);
  assert.equal(Number(recorded.net_coins), 6);
  assert.equal(Number(recorded.balance), 23);
  const ledger = await db.query(
    `select balance_after from public.transactions where event_key = 'earn:test'`
  );
  assert.equal(Number(ledger.rows[0].balance_after), 23);

  await db.query(
    `update public.apple_one_time_transactions set coin_debt = 6 where transaction_id = '9001'`
  );
  const archive = await call(
    db,
    `select public.nova_archive_reward_receipt($1) as result`,
    [owner]
  );
  assert.equal(archive.status, "awarded");
  assert.equal(Number(archive.coins), 4);
  assert.equal(Number(archive.debt_paid), 6);
  const afterArchive = await db.query(`select coins from public.profiles where id = $1`, [owner]);
  assert.equal(Number(afterArchive.rows[0].coins), 27);
  await db.close();
}

check().catch((error) => {
  console.error(error);
  process.exit(1);
});
