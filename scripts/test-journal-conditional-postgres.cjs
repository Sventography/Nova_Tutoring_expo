'use strict';
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

async function run() {
  const db = new PGlite();
  const owner = '00000000-0000-4000-8000-000000000001';
  const other = '00000000-0000-4000-8000-000000000002';
  const client = '10000000-0000-4000-8000-000000000001';
  const newClient = '10000000-0000-4000-8000-000000000002';
  const nonce = seq => '20000000-0000-4000-8000-' + String(seq).padStart(12, '0');
  const note = {title:'Fixture', subject:'', pinned:false, body:'Original',
    created_at:'2026-01-01T00:00:00Z', updated_at:'2026-01-01T00:00:00Z'};
  const edited = {...note, body:'Offline edit'};
  const newer = {...note, body:'Second offline edit'};
  const apply = async (device, seq, edit, base, attempts = [], id = 'shared') => {
    const row = await db.query('select nova_apply_journal_mutation($1,$2,$3,$4,$5,$6,$7,$8) as result',
      [owner,device,seq,nonce(seq),edit ? 'save' : 'delete',id,edit && JSON.stringify(edit),JSON.stringify({base,attempts})]);
    return row.rows[0].result;
  };
  const noteBody = async (id = 'shared') =>
    (await db.query('select body from journal_notes where id=$1',[id])).rows[0]?.body;
  const attempt = (device, seq, payload) => ({client:device, sequence:seq, mutation:nonce(seq), note:payload});
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.jwt() returns jsonb language sql stable as $$
        select nullif(current_setting('request.jwt.claims', true), '')::jsonb
      $$;
      create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
      grant usage on schema auth to authenticated;
    `);
    await db.query('insert into auth.users values ($1),($2)', [owner,other]);
    for (const file of ['20261125003000_journal_notes_owner_only.sql',
      '20261125010000_private_journal_notes.sql','20261201030000_journal_mutation_cursors.sql',
      '20261201031000_journal_mutation_identity.sql','20261201032000_journal_conditional_writes.sql']) {
      await db.exec(readFileSync(join(__dirname,'../supabase/migrations',file),'utf8'));
    }
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({sub:owner})]);

    assert.deepEqual(await apply(client, 1, note, null), {status:'applied',present:true});
    assert.deepEqual(await apply(newClient, 1, edited, note), {status:'applied',present:true});
    assert.deepEqual(await apply(client, 2, newer, note), {status:'changed',present:true});
    assert.deepEqual(await apply(client, 2, newer, edited), {status:'conflict',present:true},
      'A lost response for a rejected revision may not be retried against the newer note.');
    assert.equal(await noteBody(), 'Offline edit');
    assert.deepEqual(await apply(client, 3, null, note), {status:'changed',present:true},
      'A stale delete requires review when a peer changed the note.');
    assert.deepEqual(await apply(newClient, 2, null, edited), {status:'applied',present:false});
    assert.deepEqual(await apply(client, 4, newer, edited), {status:'changed',present:false},
      'A delayed edit cannot restore a note deliberately deleted on the other device.');

    assert.deepEqual(await apply(client, 6, newer, null, [attempt(client,5,note)], 'offline'),
      {status:'applied',present:true}, 'The previous offline send was never delivered.');
    assert.deepEqual(await apply(client, 5, note, null, [], 'offline'), {status:'conflict',present:true},
      'The superseded request can never apply afterward.');
    assert.equal(await noteBody('offline'), newer.body);

    assert.deepEqual(await apply(client, 7, note, null, [], 'replied-late'), {status:'applied',present:true});
    assert.deepEqual(await apply(client, 8, edited, null, [attempt(client,7,note)], 'replied-late'),
      {status:'applied',present:true}, 'The prior attempt committed before its reply was lost.');
    assert.equal(await noteBody('replied-late'), edited.body);
    assert.deepEqual(await apply(newClient, 3, null, edited, [], 'replied-late'), {status:'applied',present:false});
    assert.deepEqual(await apply(client, 9, newer, null,
      [attempt(client,7,note),attempt(client,8,edited)], 'replied-late'), {status:'changed',present:false},
      'A committed predecessor followed by a peer deletion cannot fall back to the earlier empty base.');

    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({sub:other})]);
    await assert.rejects(apply(client, 10, note, null), /Registered Journal owner/);
    await db.exec('reset role; set role anon');
    await assert.rejects(apply(client, 10, note, null), /permission denied/);
    console.log('PASS conditional Journal writes, rejected replay, peer edits and deletion, offline supersession, RLS');
  } finally {
    await db.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
