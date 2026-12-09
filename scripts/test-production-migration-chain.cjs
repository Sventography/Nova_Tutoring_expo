'use strict';
// Apply the production backlog twice on a disposable database that matches
// production's current shape: profiles already have integer companion columns
// (shield default 1), companion_hint_day is absent, and purchases has no
// unique (user_id, item_id). No hosted database is contacted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const root = path.join(__dirname, '../supabase/migrations');
const chain = [
  '20261115030013_nova_archive_first_twenty.sql',
  '20261118120000_read_own_archive_award.sql',
  '20261125003000_journal_notes_owner_only.sql',
  '20261125010000_private_journal_notes.sql',
  '20261125021500_archive_server_verification.sql',
  '20261129130000_protect_profile_identity.sql',
  '20261201000000_ask_memory_storage.sql',
  '20261201000100_ask_disclosure_consent.sql',
  '20261201000110_trim_ask_memory.sql',
  '20261201030000_journal_mutation_cursors.sql',
  '20261201031000_journal_mutation_identity.sql',
  '20261201032000_journal_conditional_writes.sql',
  '20261201060000_retire_discovery_rewards.sql',
  '20261201070000_account_data_erasure.sql',
  '20261201080000_atomic_ask_turn.sql',
  '20261201081000_require_registration_eligibility.sql',
  '20261208120000_parent_corner.sql',
  '20261209040000_companion_interactions.sql',
  '20261209180000_evening_build.sql',
];

const kept = '00000000-0000-4000-8000-000000000001';
const realName = '00000000-0000-4000-8000-000000000002';
const placeholder = '00000000-0000-4000-8000-000000000003';

async function apply(db) {
  for (const file of chain) {
    try {
      await db.exec(fs.readFileSync(path.join(root, file), 'utf8'));
    } catch (error) {
      throw new Error(file + ': ' + error.message);
    }
  }
}

async function productionShape(db) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(
      id uuid primary key,
      is_anonymous boolean not null default false,
      raw_app_meta_data jsonb not null default '{}'::jsonb,
      raw_user_meta_data jsonb not null default '{}'::jsonb
    );
    create function auth.jwt() returns jsonb language sql stable as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb
    $$;
    create function auth.uid() returns uuid language sql stable as $$
      select (auth.jwt()->>'sub')::uuid
    $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean);
    create table storage.objects(id uuid, bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql as $$
      select string_to_array(name, '/')
    $$;
    create table public.profiles(
      id uuid primary key references auth.users(id),
      coins bigint not null default 0,
      purchases jsonb not null default '{}'::jsonb,
      username text,
      avatar_url text,
      updated_at timestamptz not null default now(),
      companion_shield_charges integer not null default 1,
      companion_hint_tokens integer not null default 0,
      companion_shield_last_used_at timestamptz,
      companion_hint_last_grant_at timestamptz
    );
    create table public.purchases(
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      item_id text not null,
      source text
    );
    create table public.transactions(id uuid primary key default gen_random_uuid(), user_id uuid not null);
    create table public.economy_streak_state(
      user_id uuid primary key references public.profiles(id),
      axolotl_last_used date
    );
  `);
  await db.exec(`
    insert into auth.users(id, raw_user_meta_data) values
      ('${kept}', '{"username":"Alex"}'),
      ('${realName}', '{"username":"Something Else"}'),
      ('${placeholder}', '{"username":"Kept Name"}');
    insert into public.profiles(id, username, coins, companion_shield_charges, companion_hint_tokens) values
      ('${kept}', 'Alex', 1000, 1, 0),
      ('${realName}', 'Jordan', 40, 1, 0),
      ('${placeholder}', 'student', 10, 1, 0);
    insert into public.purchases(user_id, item_id, source) values ('${kept}', 'cosmetic:owned', 'coins');
    insert into public.transactions(user_id) values ('${kept}'), ('${realName}');
    insert into public.economy_streak_state(user_id, axolotl_last_used) values ('${kept}', null);
    grant select, delete on public.profiles, public.transactions, public.purchases, public.economy_streak_state to service_role;
  `);
}

async function shields(db) {
  const rows = await db.query(`select id, username, companion_shield_charges as shield, companion_hint_tokens as hints
    from public.profiles order by id`);
  return rows.rows;
}

async function check() {
  const db = new PGlite();
  try {
    await productionShape(db);
    assert.equal((await db.query(`select column_name from information_schema.columns
      where table_name = 'profiles' and column_name = 'companion_hint_day'`)).rows.length, 0);

    await apply(db);
    let rows = await shields(db);
    assert.deepEqual(rows.map(row => [row.username, Number(row.shield), Number(row.hints)]), [
      ['Alex', 1, 0],
      ['Jordan', 1, 0],
      ['Kept Name', 1, 0],
    ], 'existing shields and real usernames stay; only a placeholder username is filled');
    assert.equal((await db.query(`select companion_hint_day from public.profiles where id = $1`, [kept])).rows[0].companion_hint_day, null);
    assert.equal((await db.query(`select indexname from pg_indexes where indexname = 'purchases_user_item_uidx'`)).rows.length, 1);

    await db.exec('grant select, update on public.profiles to authenticated');
    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${kept}","role":"authenticated"}', false); set role authenticated`);
    await assert.rejects(
      db.query(`update public.profiles set companion_shield_charges = 0 where id = $1`, [kept]),
      /server-owned/
    );
    await assert.rejects(
      db.query(`insert into public.nova_campfire(user_id, logs_held) values ($1, 1)`, [kept]),
      /permission denied|row-level security/
    );
    await assert.rejects(
      db.query(`select public.nova_campfire($1, 'buy-log')`, [kept]),
      /permission denied/
    );
    await db.exec('reset role');
    assert.equal(Number((await db.query(`select companion_shield_charges as shield from public.profiles where id = $1`, [kept])).rows[0].shield), 1);

    await apply(db);
    rows = await shields(db);
    assert.deepEqual(rows.map(row => [row.username, Number(row.shield)]), [
      ['Alex', 1], ['Jordan', 1], ['Kept Name', 1],
    ], 'a second apply does not reset shields or real names');

    await db.exec('set role service_role');
    await db.exec(`insert into public.nova_campfire(user_id, logs_held) values ('${kept}', 0)`);
    await db.exec(`insert into public.nova_adventure_bosses(user_id, adventure_id, cosmetic_id) values ('${kept}', 'silent-film', 'cosmetic:boss-film-slate')`);
    assert.equal((await db.query(`select public.nova_erase_account_data($1) as erased`, [kept])).rows[0].erased, true);
    assert.equal((await db.query('select count(*)::int as n from public.nova_campfire where user_id = $1', [kept])).rows[0].n, 0);
    assert.equal((await db.query('select count(*)::int as n from public.nova_adventure_bosses where user_id = $1', [kept])).rows[0].n, 0);
    assert.equal((await db.query('select count(*)::int as n from public.profiles where id = $1', [kept])).rows[0].n, 0);
    assert.equal((await db.query('select count(*)::int as n from public.transactions where user_id = $1', [realName])).rows[0].n, 1);
    assert.equal((await db.query('select count(*)::int as n from public.profiles where id = $1', [realName])).rows[0].n, 1);
    await db.exec('reset role');

    const duplicates = new PGlite();
    await duplicates.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create table public.profiles(id uuid primary key, coins bigint not null default 0, purchases jsonb not null default '{}'::jsonb);
      create table public.purchases(id uuid primary key default gen_random_uuid(), user_id uuid not null, item_id text not null, source text);
      insert into public.profiles(id, coins) values ('${kept}', 500);
      insert into public.purchases(user_id, item_id, source) values
        ('${kept}', 'cosmetic:aurora-burst', 'coins'),
        ('${kept}', 'cosmetic:aurora-burst', 'coins');
      grant select, update on public.profiles to service_role;
      grant select, insert on public.purchases to service_role;
    `);
    await duplicates.exec(fs.readFileSync(path.join(root, '20261209040000_companion_interactions.sql'), 'utf8'));
    await duplicates.exec(fs.readFileSync(path.join(root, '20261209180000_evening_build.sql'), 'utf8'));
    assert.equal((await duplicates.query(`select indexname from pg_indexes where indexname = 'purchases_user_item_uidx'`)).rows.length, 0);
    await duplicates.exec('set role service_role');
    const bought = await duplicates.query(`select public.nova_buy_companion_cosmetic($1, 'cosmetic:night-keepsake') as result`, [kept]);
    assert.equal(bought.rows[0].result.status, 'applied');
    assert.equal((await duplicates.query(`select count(*)::int as n from public.purchases where item_id = 'cosmetic:aurora-burst'`)).rows[0].n, 2);
    await duplicates.close();

    console.log('PASS production-shaped migration chain, second apply, shield preservation, authenticated companion lock, and duplicate purchases');
  } finally {
    await db.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
