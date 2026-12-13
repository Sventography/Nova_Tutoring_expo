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

  console.log("PASS: one-time Apple purchases collect debt, keep order, and restore grants.");
}

check().catch((error) => {
  console.error(error);
  process.exit(1);
});
