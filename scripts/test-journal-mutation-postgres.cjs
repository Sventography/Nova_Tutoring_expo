'use strict';
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

async function run() {
  const db = new PGlite();
  const a = '00000000-0000-4000-8000-000000000001';
  const b = '00000000-0000-4000-8000-000000000002';
  const client = '10000000-0000-4000-8000-000000000001';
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
    await db.query('insert into auth.users values ($1),($2)', [a,b]);
    for (const file of ['20261125003000_journal_notes_owner_only.sql',
      '20261125010000_private_journal_notes.sql','20261201030000_journal_mutation_cursors.sql','20261201031000_journal_mutation_identity.sql']) {
      await db.exec(readFileSync(join(__dirname,'../supabase/migrations',file),'utf8'));
    }
    const signIn = async (user, anonymous = false) => {
      await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({sub:user,is_anonymous:anonymous})]);
    };
    const note = {title:'Synthetic note', subject:'', body:'Device A', pinned:false,
      created_at:'2026-01-01T00:00:00Z', updated_at:'2026-01-01T00:00:00Z'};
    const apply = async (owner,seq,op,value = null,nonce = "20000000-0000-4000-8000-" + String(seq).padStart(12,"0"),id = "shared") =>
      (await db.query("select nova_apply_journal_mutation($1,$2,$3,$4,$5,$6,$7)::jsonb as result",
        [owner,client,seq,nonce,op,id,value === null ? null : JSON.stringify(value)])).rows[0].result;
    await signIn(a);
    assert.deepEqual(await apply(a,1,'save',note), {status:'applied',present:true});
    const fork = '30000000-0000-4000-8000-000000000001';
    assert.deepEqual(await apply(a,1,'save',{...note, body:'Different'},fork),{status:'conflict',present:true});
    assert.deepEqual(await apply(a,1,'save',note,fork,'not-yet-uploaded'),{status:'conflict',present:false});
    assert.deepEqual(await apply(a,1,'delete',null,fork),{status:'conflict',present:true});
    assert.deepEqual((await db.query('select body from journal_notes')).rows,[{body:'Device A'}]);
    // A prior release still has normal owner-only table access. It edits and then deletes.
    await db.query("update journal_notes set body='Peer edit' where id='shared'");
    assert.deepEqual(await apply(a,1,'save',note), {status:'replayed',present:true});
    assert.deepEqual((await db.query('select body from journal_notes')).rows,[{body:'Peer edit'}]);
    await db.query("delete from journal_notes where id='shared'");
    assert.deepEqual(await apply(a,1,'save',note), {status:'replayed',present:false});
    assert.deepEqual(await apply(a,1,'confirm'), {status:'replayed',present:false});
    await assert.rejects(apply(a,2,'confirm'), /Unconfirmed Journal operation/);
    // A rejected row and its cursor must roll back together. Retry the same sequence.
    await assert.rejects(apply(a,2,'save',{...note,title:'x'.repeat(161)}), /check constraint/);
    assert.equal((await apply(a,2,'save',note)).status,'applied');
    assert.equal((await apply(a,3,'delete')).present,false);
    await db.query("insert into journal_notes(user_id,id,title,body) values($1,'shared','Recreated','Device B')",[a]);
    assert.deepEqual(await apply(a,3,'delete'), {status:'replayed',present:true});
    assert.deepEqual(await apply(a,1,'save',note), {status:'conflict',present:true});
    assert.deepEqual((await db.query('select body from journal_notes')).rows,[{body:'Device B'}]);
    await assert.rejects(db.query('select * from journal_mutation_cursors'), /permission denied/);
    await signIn(b);
    assert.deepEqual((await db.query('select id from journal_notes')).rows,[]);
    await assert.rejects(apply(a,4,'delete'),/Registered Journal owner/);
    assert.equal((await apply(b,1,'save',note)).status,'applied');
    await signIn(b,true);
    await assert.rejects(apply(b,2,'delete'),/Registered Journal owner/);
    await db.exec('reset role; set role anon');
    await assert.rejects(apply(b,2,'save',note),/permission denied/);
    await db.exec('reset role');
    const cursors = (await db.query('select * from journal_mutation_cursors order by user_id')).rows;
    assert.equal(cursors.length,2);
    assert.deepEqual(Object.keys(cursors[0]), ['user_id','client_id','last_sequence','last_mutation']);
    assert.equal(Number(cursors[0].last_sequence),3);
    await db.query('delete from auth.users where id=$1',[a]);
    assert.deepEqual((await db.query('select user_id from journal_mutation_cursors')).rows,[{user_id:b}]);
    assert.deepEqual((await db.query('select user_id from journal_notes')).rows,[{user_id:b}]);
    console.log('PASS atomic Journal receipts, replay after peer edit/deletion/recreation, RLS, bounded cursors and cascade.');
  } finally { await db.close(); }
}
run().catch(error => {console.error(error); process.exitCode = 1;});
