'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

async function check() {
  const db = new PGlite();
  const owner = '00000000-0000-4000-8000-000000000001';
  const peer = '00000000-0000-4000-8000-000000000002';
  const tables = ['nova_ai_consents', 'ai_memory_summaries', 'ask_messages', 'transactions'];
  const erase = id => db.query('select public.nova_erase_account_data($1) as erased', [id]);
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls');
    for (const name of tables) await db.exec('create table ' + name + '(user_id uuid not null)');
    await db.exec('create table profiles(id uuid primary key); grant select,insert,delete on all tables in schema public to service_role');
    await db.exec(fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261201070000_account_data_erasure.sql'), 'utf8'));
    for (const name of [...tables, 'profiles']) await db.query('insert into ' + name + ' values($1), ($2)', [owner, peer]);
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(erase(peer), /permission denied/);
      await db.exec('reset role');
    }
    await db.exec('revoke delete on profiles from service_role; set role service_role');
    await assert.rejects(erase(owner), /permission denied/);
    assert.equal((await db.query('select count(*) as n from ask_messages')).rows[0].n, 2, 'erasure is atomic on failure');
    await db.exec('reset role; grant delete on profiles to service_role; set role service_role');
    assert.deepEqual((await erase(owner)).rows, [{ erased: true }], 'older project without rename history');
    for (const name of [...tables, 'profiles']) {
      assert.deepEqual(Object.values((await db.query('select * from ' + name)).rows[0]), [peer], name);
      assert.equal((await db.query('select count(*) as n from ' + name)).rows[0].n, 1);
    }
    await db.exec('reset role; create table username_change_history(user_id uuid); grant select,delete on username_change_history to service_role');
    await db.query('insert into username_change_history values($1),($2)', [owner, peer]);
    await db.exec('set role service_role');
    await erase(owner);
    assert.deepEqual((await db.query('select user_id from username_change_history')).rows, [{user_id: peer}]);
    console.log('PASS atomic erasure, server-only permission, optional history, peer isolation and idempotent retry');
  } finally { await db.close(); }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
