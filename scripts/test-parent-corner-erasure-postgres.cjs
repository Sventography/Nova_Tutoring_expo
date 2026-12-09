'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

async function check() {
  const db = new PGlite();
  const owner = '00000000-0000-4000-8000-000000000001';
  const peer = '00000000-0000-4000-8000-000000000002';
  const hash = 'a'.repeat(64);
  const salt = 'b'.repeat(32);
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
      create table nova_ai_consents(user_id uuid);
      create table ai_memory_summaries(user_id uuid);
      create table ask_messages(user_id uuid);
      create table transactions(user_id uuid);
      create table profiles(id uuid primary key);
      grant select, delete on nova_ai_consents, ai_memory_summaries, ask_messages, transactions, profiles to service_role;
    `);
    const migration = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261208120000_parent_corner.sql'), 'utf8');
    await db.exec(migration);
    for (const id of [owner, peer]) {
      await db.query('insert into auth.users(id) values($1)', [id]);
      await db.query('insert into profiles(id) values($1)', [id]);
      await db.query('insert into nova_ai_consents(user_id) values($1)', [id]);
      await db.query(
        'insert into parent_corner_pins(user_id, pin_hash, pin_salt, pin_iterations) values($1,$2,$3,20000)',
        [id, hash, salt]
      );
    }
    await assert.rejects(
      db.query("insert into parent_corner_pins(user_id, pin_hash, pin_salt, pin_iterations) values($1,'1234',$2,20000)", [owner, salt]),
      /parent_corner_pins_material_check/
    );

    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${owner}"}', false); set role authenticated`);
    assert.deepEqual((await db.query('select user_id from parent_corner_pins')).rows, [{ user_id: owner }]);
    await db.query('delete from parent_corner_pins where user_id = $1', [peer]);
    assert.equal((await db.query('select count(*)::int as n from parent_corner_pins')).rows[0].n, 1);
    await db.exec('reset role');
    await db.exec('set role anon');
    await assert.rejects(db.query('select user_id from parent_corner_pins'), /permission denied/);
    await assert.rejects(db.query('select public.nova_erase_account_data($1)', [owner]), /permission denied/);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(db.query('select public.nova_erase_account_data($1)', [owner]), /permission denied/);
    await db.exec('reset role; set role service_role');
    assert.deepEqual((await db.query('select public.nova_erase_account_data($1) as erased', [owner])).rows, [{ erased: true }]);
    assert.deepEqual((await db.query('select user_id from parent_corner_pins')).rows, [{ user_id: peer }]);
    assert.deepEqual((await db.query('select user_id from nova_ai_consents')).rows, [{ user_id: peer }]);
    await db.exec('reset role');
    await db.query('delete from auth.users where id = $1', [peer]);
    assert.deepEqual((await db.query('select user_id from parent_corner_pins')).rows, []);
    console.log('PASS parent corner PIN policies, account erasure, and auth-user cascade');
  } finally {
    await db.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
