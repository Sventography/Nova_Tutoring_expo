'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const A = '00000000-0000-0000-0000-000000000001';
const B = '00000000-0000-0000-0000-000000000002';
const storage = '20261201000000_ask_memory_storage.sql';
const historical = '20260807230500_nova_ai_memory_compaction.sql';
const consent = '20261201000100_ask_disclosure_consent.sql';
const trim = '20261201000110_trim_ask_memory.sql';
const migration = (db, file) => db.exec(readFileSync(join(__dirname, '../supabase/migrations', file), 'utf8'));
const one = async (db, sql, args = []) => (await db.query(sql, args)).rows[0];

// Use the actual historical summary migration. Vary the message ID/metadata
// shape on the real base table to represent installations predating this repair.
async function existing(db, kind) {
  await migration(db, storage);
  await db.exec('drop table ai_memory_summaries');
  await migration(db, historical);
  await db.exec(`
    alter table ask_messages alter column id drop identity;
    alter table ask_messages alter column created_at drop default;
    create policy existing_read_own on ask_messages for select to authenticated using(false);
    grant select(content) on ask_messages to authenticated;
    grant select on ai_memory_summaries to public;
  `);
  let oldId;
  if (kind === 'uuid') {
    await db.exec("alter table ask_messages alter column id type uuid using gen_random_uuid()");
    oldId = '00000000-0000-0000-0000-0000000000bb';
  } else {
    await db.exec(`
      alter table ask_messages drop column pinned;
      drop trigger ai_memory_summaries_set_updated_at on ai_memory_summaries;
      drop function public.set_updated_at();
    `);
    oldId = '9007199254740993';
  }
  await db.query("insert into ask_messages(id,user_id,role,content,created_at) values ($1,$2,'user','previous fixture','2020-01-01')", [oldId,B]);
  await db.query("insert into ai_memory_summaries(user_id,summary,source_memory_limit) values ($1,'old summary',11)", [B]);
  return oldId;
}

async function check(kind) {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
    `);
    await db.query('insert into auth.users values ($1), ($2)', [A,B]);
    const oldId = kind === 'empty' ? null : await existing(db, kind);
    const helper = kind === 'uuid' && await one(db, "select pg_get_functiondef('public.set_updated_at()'::regprocedure) definition");
    await migration(db, storage);
    await migration(db, storage); // Safe local replay, including existing identity sequences and trigger.
    await migration(db, consent);
    await migration(db, trim);
    if (oldId) {
      assert.deepEqual(await one(db, 'select id::text, content from ask_messages where user_id=$1',[B]),
        {id:oldId, content:'previous fixture'});
      assert.equal((await one(db, 'select summary from ai_memory_summaries where user_id=$1',[B])).summary,'old summary');
      if (helper) assert.deepEqual(await one(db, "select pg_get_functiondef('public.set_updated_at()'::regprocedure) definition"),helper);
      assert.equal((await one(db, "select count(*)::int n from pg_policies where tablename='ask_messages' and policyname='existing_read_own'")).n,1);
    }
    for (const role of ['anon','authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select content from ask_messages'), /permission denied/);
      await assert.rejects(db.query('select summary from ai_memory_summaries'), /permission denied/);
      await assert.rejects(db.query('select * from nova_ai_consents'), /permission denied/);
      await assert.rejects(db.query('select nova_clear_ask_memory($1)', [A]), /permission denied/);
      await assert.rejects(db.query('select nova_trim_ask_memory($1,gen_random_uuid(),0)', [A]), /permission denied/);
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    const version = (await one(db,"insert into nova_ai_consents(user_id,disclosure_version) values ($1,'ask-openai-v1') returning memory_revision", [A])).memory_revision;
    const turn = (rev, question, answer) => db.query('select nova_store_ask_turn($1,$2,$3,$4)',[A,rev,question,answer]);
    const summary = rev => db.query("select nova_store_ask_summary($1,$2,'synthetic summary',10,2,now(),'fixture')",[A,rev]);
    await turn(version,'pin this','discard this');
    await db.query("update ask_messages set pinned=true where user_id=$1 and content='pin this'", [A]);
    await turn(version,'fresh question','fresh answer');
    await summary(version);
    await db.query('select nova_trim_ask_memory($1,$2,2)',[A,version]);
    const accountRows = (await db.query('select content from ask_messages where user_id=$1 order by created_at, id',[A])).rows;
    assert.deepEqual(accountRows.map(r => r.content),['pin this','fresh question','fresh answer']);
    if (kind === 'bigint') {
      assert.equal((await one(db,'select bool_and(id>$2::bigint) ok from ask_messages where user_id=$1',[A,oldId])).ok,true);
    }
    await db.query('select nova_clear_ask_memory($1)', [A]);
    await turn(version,'stale','discarded');
    await summary(version);
    assert.equal((await one(db, 'select count(*)::int n from ask_messages where user_id=$1',[A])).n,0);
    assert.equal((await one(db, 'select count(*)::int n from ai_memory_summaries where user_id=$1',[A])).n,0);
    const renewed = await one(db, 'select disclosure_version,memory_revision from nova_ai_consents where user_id=$1',[A]);
    assert.equal(renewed.disclosure_version,'ask-openai-v1');
    assert.notEqual(renewed.memory_revision,version);
    await turn(renewed.memory_revision,'new question','new answer');
    await db.query('select nova_trim_ask_memory($1,$2,0)',[A,version]);
    assert.equal((await one(db, 'select count(*)::int n from ask_messages where user_id=$1',[A])).n,2);
    if (oldId) assert.equal((await one(db, 'select content from ask_messages where user_id=$1',[B])).content,'previous fixture');
    console.log('PASS '+kind+' database: actual migrations, service-only reads, ordered turns, trim, erasure, and stale-request rejection');
  } finally { await db.close(); }
}

(async () => {
  for (const kind of ['empty','bigint','uuid']) await check(kind);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
