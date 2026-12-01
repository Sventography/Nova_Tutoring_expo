'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

async function run() {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth;
      create table auth.users (id int primary key, raw_app_meta_data jsonb,
        raw_user_meta_data jsonb, is_anonymous boolean default false);
      insert into auth.users(id) values (1);`);
    const migration = readFileSync(join(__dirname,
      '../supabase/migrations/20261201081000_require_registration_eligibility.sql'), 'utf8');
    await db.exec(migration);
    await db.exec(migration);
    const register = (trusted, client, anonymous) => db.query(
      'insert into auth.users values (2,$1,$2,$3)', [trusted, client, anonymous]);
    const approved = {nova_registration_eligible: true};
    for (const trusted of [null, {}, {nova_registration_eligible:'true'}, {nova_registration_eligible:false}]) {
      await assert.rejects(register(trusted, approved, false), { code:'42501' });
    }
    await assert.rejects(register(approved, {}, true), { code:'42501' });
    await assert.rejects(register(approved, {}, null), { code:'42501' });
    await register(approved, null, false);
    await db.exec("update auth.users set raw_user_meta_data = '{}' where id = 1");
    assert.deepEqual((await db.query('select id from auth.users order by id')).rows, [{id:1}, {id:2}]);
    console.log('PASS protected registration, anonymous denial, existing accounts and repeat migration');
  } finally {
    await db.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
