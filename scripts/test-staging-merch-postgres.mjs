// Run from a disposable workspace with @electric-sql/pglite installed.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key);
INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000001');`);
await db.exec(fs.readFileSync(process.argv[2], 'utf8'));
const scalar = async sql => (await db.query(sql)).rows[0];
const start = await scalar(`select * from nova_create_merch_checkout_order('00000000-0000-4000-8000-000000000001','nova-sandbox-plush',0)`);
assert.equal(start.merchandise_cash_due_cents,850);
const order = start.order_id;
await db.exec(`select nova_mark_merch_order_payment_pending('${order}','cs_test_fixture');`);
const receipts = await Promise.all(Array.from({length:12},()=>scalar(`select * from nova_finalize_merch_payment('${order}','cs_test_fixture',1620,'usd')`)));
assert.equal(receipts.filter(x=>x.finalized).length,1);
const paid=await scalar(`select status,tax_amount_cents,payment_total_cents from merch_orders where id='${order}'`);
assert.deepEqual(paid,{status:'paid',tax_amount_cents:75,payment_total_cents:1620});
await assert.rejects(db.exec(`select * from nova_finalize_merch_payment('${order}','cs_other',1620,'usd')`));
await assert.rejects(db.exec(`select * from nova_finalize_merch_payment('${order}','cs_test_fixture',1,'usd')`));
const claim=await scalar(`select * from nova_claim_merch_notification('${order}','owner_fulfillment','sink@example.invalid','fixture','{"subject":"test"}')`);
assert.equal(claim.claimed,true);
const busy=await scalar(`select * from nova_claim_merch_notification('${order}','owner_fulfillment','attacker@example.invalid','fixture','{"subject":"changed"}')`);
assert.equal(busy.claimed,false); assert.equal(busy.recipient,'sink@example.invalid');
assert.deepEqual(busy.payload,{subject:'test'});
await db.exec(`select nova_complete_merch_notification('${order}','owner_fulfillment','staging_capture:fixture')`);
const replay=await scalar(`select * from nova_claim_merch_notification('${order}','owner_fulfillment','sink@example.invalid','fixture','{}')`);
assert.equal(replay.claimed,false);assert.equal(replay.notification_status,'sent');assert.equal(replay.attempts,1);
for (const role of ['anon','authenticated']) {
  await db.exec('SET ROLE '+role);
  await assert.rejects(db.query('select * from merch_orders'));
  await assert.rejects(db.query(`select * from nova_finalize_merch_payment('${order}','cs_test_fixture',1620,'usd')`));
  await db.exec('RESET ROLE');
}
const second=await scalar(`select * from nova_create_merch_checkout_order('00000000-0000-4000-8000-000000000001','nova-sandbox-plush',0)`);
await db.exec(`select nova_cancel_merch_checkout_order('${second.order_id}','fixture_cancel')`);
await assert.rejects(db.query(`select * from nova_finalize_merch_payment('${second.order_id}','cs_test_cancelled',1620,'usd')`));
// Compatibility with the existing reward-reservation contract, without
// installing any earned-reward triggers or modifying Nova Coins.
await db.exec(`update merch_reward_wallets set balance=1000,lifetime_earned=1000 where user_id='00000000-0000-4000-8000-000000000001'`);
const discounted=await scalar(`select * from nova_create_merch_checkout_order('00000000-0000-4000-8000-000000000001','nova-sandbox-plush',200)`);
assert.equal(discounted.merchandise_cash_due_cents,750);
await db.exec(`select nova_mark_merch_order_payment_pending('${discounted.order_id}','cs_test_discount');`);
const discountedReceipts=await Promise.all(Array.from({length:12},()=>scalar(`select * from nova_finalize_merch_payment('${discounted.order_id}','cs_test_discount',1520,'usd')`)));
assert.equal(discountedReceipts.filter(x=>x.finalized).length,1);
assert.equal((await scalar(`select balance from merch_reward_wallets`)).balance,800);
assert.equal((await scalar(`select count(*)::int as count from merch_reward_ledger`)).count,1);
console.log('PASS: staging schema, one settlement, immutable notification claims, replay, cancellation, private tables/RPCs');
await db.close();
