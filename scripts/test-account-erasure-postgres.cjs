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
    // Match the observed staging starting point without reading any user data.
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key, raw_app_meta_data jsonb,
        raw_user_meta_data jsonb, is_anonymous boolean default false);
      create function auth.jwt() returns jsonb language sql stable as $$
        select nullif(current_setting('request.jwt.claims', true), '')::jsonb
      $$;
      create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
      create table profiles(id uuid primary key); create table transactions(user_id uuid not null);
      grant select, insert, delete on profiles, transactions to service_role;
    `);
    const migrations = path.join(__dirname, '../supabase/migrations');
    const files = fs.readdirSync(migrations).filter(file =>
      file === '20261125003000_journal_notes_owner_only.sql' ||
      file === '20261125010000_private_journal_notes.sql' || file.startsWith('20261201')
    ).sort();
    for (const file of files) await db.exec(fs.readFileSync(path.join(migrations, file), 'utf8'));
    for (const id of [owner, peer]) {
      await db.query('insert into auth.users(id,raw_app_meta_data) values($1,$2)',
        [id, {nova_registration_eligible: true}]);
      await db.query('insert into profiles(id) values($1)', [id]);
      await db.query('insert into transactions(user_id) values($1)', [id]);
      await db.query("insert into nova_ai_consents(user_id,disclosure_version) values($1,'fixture')", [id]);
      await db.query("insert into ask_messages(user_id, role, content) values($1,'user','fixture')", [id]);
      await db.query('insert into ai_memory_summaries(user_id) values($1)', [id]);
      await db.query("insert into journal_notes(user_id,id,title) values($1,'same','fixture')", [id]);
      await db.query("insert into journal_mutation_cursors values($1,gen_random_uuid(),1,gen_random_uuid())", [id]);
    }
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
      const column = name === 'profiles' ? 'id' : 'user_id';
      assert.deepEqual((await db.query('select ' + column + ' as owner from ' + name)).rows, [{owner: peer}], name);
    }
    await db.exec('reset role; create table username_change_history(user_id uuid); grant select,delete on username_change_history to service_role');
    await db.query('insert into username_change_history values($1),($2)', [owner, peer]);
    await db.exec('set role service_role');
    await erase(owner);
    assert.deepEqual((await db.query('select user_id from username_change_history')).rows, [{user_id: peer}]);
    // Supabase Auth performs this final step only after erasure commits.
    await db.exec('reset role');
    await db.query('delete from auth.users where id=$1', [owner]);
    for (const name of ['journal_notes', 'journal_mutation_cursors']) {
      assert.deepEqual((await db.query('select user_id from ' + name)).rows, [{user_id: peer}], name);
    }
    console.log('PASS ordered release migrations, atomic erasure, server-only access, optional history, Journal cascade and peer isolation');
  } finally { await db.close(); }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
