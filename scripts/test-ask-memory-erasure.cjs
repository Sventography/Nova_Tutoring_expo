'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

async function check() {
  const db = new PGlite();
  const a = '00000000-0000-0000-0000-000000000001';
  const b = '00000000-0000-0000-0000-000000000002';
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create table public.ask_messages(user_id uuid, role text, content text, pinned boolean default false);
      create table public.ai_memory_summaries(user_id uuid primary key, summary text, source_memory_limit int,
        summarized_message_count int, last_compacted_message_at timestamptz, model text);
      grant select, insert, update, delete on public.ask_messages, public.ai_memory_summaries to service_role;
    `);
    await db.exec(readFileSync(join(__dirname, '../supabase/migrations/20261201000100_ask_disclosure_consent.sql'), 'utf8'));
    await db.query('insert into auth.users values ($1), ($2)', [a, b]);
    await db.exec('set role service_role');
    const {rows} = await db.query("insert into nova_ai_consents(user_id, disclosure_version) values ($1, 'ask-openai-v1') returning memory_revision", [a]);
    const version = rows[0].memory_revision;
    const turn = () => db.query("select nova_store_ask_turn($1,$2,'synthetic question','synthetic answer')", [a, version]);
    const summary = () => db.query("select nova_store_ask_summary($1,$2,'synthetic summary',10,2,now(),'fixture')", [a, version]);
    await turn(); await summary();
    await db.query('update ask_messages set pinned=true where user_id=$1', [a]);
    await db.query("insert into ask_messages values ($1,'user','separate',true)", [b]);
    await db.query('select nova_clear_ask_memory($1)', [a]);
    await turn(); await summary(); // A late completion from before erasure.
    assert.deepEqual((await db.query('select user_id, content from ask_messages')).rows, [{user_id:b, content:'separate'}]);
    assert.deepEqual((await db.query('select summary from ai_memory_summaries')).rows, []);
    const consent = (await db.query('select disclosure_version,memory_revision from nova_ai_consents where user_id=$1', [a])).rows[0];
    assert.equal(consent.disclosure_version, 'ask-openai-v1');
    assert.notEqual(consent.memory_revision, version);
    await db.query("select nova_store_ask_turn($1,$2,'fresh','answer')", [a, consent.memory_revision]);
    assert.equal((await db.query('select count(*)::int n from ask_messages where user_id=$1', [a])).rows[0].n, 2);
    await db.exec('set role authenticated');
    await assert.rejects(db.query('select nova_clear_ask_memory($1)', [a]), /permission denied/);
    await assert.rejects(db.query('select * from nova_ai_consents'), /permission denied/);
    console.log('PASS owner-scoped history and summary erasure, stale writes, retained consent and service-only access');
  } finally { await db.close(); }
}
check().catch(error => { console.error(error.message); process.exitCode = 1; });
