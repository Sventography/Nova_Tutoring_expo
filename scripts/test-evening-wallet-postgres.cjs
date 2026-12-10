"use strict";
// Coin awards and log purchases on a disposable database. No hosted project is contacted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");

const owner = "00000000-0000-4000-8000-000000000001";
const poor = "00000000-0000-4000-8000-000000000002";
const root = path.resolve(__dirname, "..");

async function check() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create table public.profiles(
        id uuid primary key,
        coins bigint not null default 0,
        purchases jsonb not null default '{}'::jsonb,
        updated_at timestamptz not null default now()
      );
      create table public.transactions(
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null,
        event_key text,
        kind text,
        amount bigint,
        balance_after bigint
      );
      create table public.purchases(
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null,
        item_id text not null,
        source text
      );
      create table public.journal_notes(
        user_id uuid not null,
        id text not null,
        title text not null,
        subject text not null default '',
        body text not null default '',
        created_at timestamptz not null default now(),
        primary key (user_id, id)
      );
      create table public.nova_daily_quest_claims(
        user_id uuid not null,
        day_key date not null,
        quest_id text not null,
        coins_awarded integer not null,
        primary key (user_id, day_key, quest_id)
      );
      insert into auth.users(id) values ('${owner}'), ('${poor}');
      insert into public.profiles(id, coins) values ('${owner}', 100), ('${poor}', 10);
      grant select, update on public.profiles to service_role;
      grant select, insert on public.transactions, public.purchases to service_role;
    `);
    await db.exec(fs.readFileSync(path.join(root, "scripts/daily-quest-existing-wallet.sql"), "utf8"));
    await db.exec(fs.readFileSync(path.join(root, "supabase/migrations/20261209180000_evening_build.sql"), "utf8"));

    await db.exec(`
      insert into public.journal_notes(user_id, id, title, subject, body, created_at) values
        ('${owner}', 'recent-note', 'Still new', '', 'Not ready yet.', now() - interval '2 days'),
        ('${owner}', 'older-note', 'The river note', 'Weather', 'The river was high after class.', now() - interval '8 days'),
        ('${owner}', 'second-note', 'A second page', '', 'We labeled the diagram.', now() - interval '9 days');
    `);

    let opened = await db.query(`select public.nova_time_capsule($1) as result`, [owner]);
    assert.equal(opened.rows[0].result.status, "quiz");
    assert.equal(opened.rows[0].result.note_id, "second-note", "the oldest due note comes back first");
    assert.equal(opened.rows[0].result.correct_a, undefined);
    const key = opened.rows[0].result.note_id;
    const stored = (await db.query(`select correct_a, correct_b from public.journal_time_capsules where note_id = $1`, [key])).rows[0];
    const wrongA = Number(stored.correct_a) === 0 ? 1 : 0;
    const missed = await db.query(`select public.nova_time_capsule($1, $2, $3, $4) as result`, [owner, key, wrongA, 0]);
    assert.equal(missed.rows[0].result.status, "incorrect");
    assert.equal(Number((await db.query(`select coins from public.profiles where id = $1`, [owner])).rows[0].coins), 100);

    const paid = await db.query(`select public.nova_time_capsule($1, $2, $3, $4) as result`, [owner, key, stored.correct_a, stored.correct_b]);
    assert.equal(paid.rows[0].result.status, "applied");
    assert.equal(Number(paid.rows[0].result.coins_awarded), 12);
    assert.equal(Number(paid.rows[0].result.balance), 112);
    const replay = await db.query(`select public.nova_time_capsule($1, $2, $3, $4) as result`, [owner, key, stored.correct_a, stored.correct_b]);
    assert.equal(replay.rows[0].result.status, "duplicate");
    assert.equal(Number(replay.rows[0].result.coins_awarded), 0);
    assert.equal(Number((await db.query(`select coins from public.profiles where id = $1`, [owner])).rows[0].coins), 112);
    assert.equal(Number((await db.query(`select count(*)::int as n from public.transactions where event_key = $1`, [`time-capsule:${owner}:${key}`])).rows[0].n), 1);

    const next = await db.query(`select public.nova_time_capsule($1) as result`, [owner]);
    assert.equal(next.rows[0].result.note_id, "older-note");
    const second = (await db.query(`select correct_a, correct_b from public.journal_time_capsules where note_id = 'older-note'`)).rows[0];
    const secondPaid = await db.query(`select public.nova_time_capsule($1, 'older-note', $2, $3) as result`, [owner, second.correct_a, second.correct_b]);
    assert.equal(secondPaid.rows[0].result.status, "applied");
    assert.equal(Number((await db.query(`select coins from public.profiles where id = $1`, [owner])).rows[0].coins), 124);

    const bridged = await db.query(`select public.nova_campfire_resolve($1::date[], $2::date, 1, null, 0) as result`, [["2026-12-07", "2026-12-09"], "2026-12-09"]);
    assert.equal(bridged.rows[0].result.streak, 2);
    assert.equal(bridged.rows[0].result.logs_held, 0);
    assert.equal(bridged.rows[0].result.protected_day, "2026-12-08");
    const keptOnlyToday = await db.query(`select public.nova_campfire_resolve($1::date[], $2::date, 0, null, 0) as result`, [["2026-12-07", "2026-12-09"], "2026-12-09"]);
    assert.equal(keptOnlyToday.rows[0].result.streak, 1);
    const tooWide = await db.query(`select public.nova_campfire_resolve($1::date[], $2::date, 1, null, 3) as result`, [["2026-12-06"], "2026-12-09"]);
    assert.equal(tooWide.rows[0].result.streak, 0);
    assert.equal(tooWide.rows[0].result.logs_held, 1);

    const today = (await db.query(`select to_char((timezone('America/New_York', now()))::date, 'YYYY-MM-DD') as today`)).rows[0].today;
    for (const quest of ["complete_quiz", "quiz_correct_10", "quiz_score_80"]) {
      await db.exec(`insert into public.nova_daily_quest_claims(user_id, day_key, quest_id, coins_awarded) values
        ('${owner}', '${today}'::date, '${quest}', 15),
        ('${owner}', '${today}'::date - 1, '${quest}', 15),
        ('${poor}', '${today}'::date, '${quest}', 15)`);
    }
    const state = await db.query(`select public.nova_campfire($1, 'state') as result`, [owner]);
    assert.equal(state.rows[0].result.status, "ready");
    assert.equal(state.rows[0].result.streak, 2);
    assert.equal(state.rows[0].result.flame, 2);

    const bought = await db.query(`select public.nova_campfire($1, 'buy-log') as result`, [owner]);
    assert.equal(bought.rows[0].result.status, "applied");
    assert.equal(Number(bought.rows[0].result.balance), 84);
    assert.equal(bought.rows[0].result.logs_held, 1);
    const held = await db.query(`select public.nova_campfire($1, 'buy-log') as result`, [owner]);
    assert.equal(held.rows[0].result.status, "held");
    assert.equal(Number(held.rows[0].result.balance), 84);
    await db.exec(`update public.nova_campfire set logs_held = 0, logs_bought = 0 where user_id = '${owner}'`);
    const repaired = await db.query(`select public.nova_campfire($1, 'buy-log') as result`, [owner]);
    assert.equal(repaired.rows[0].result.status, "duplicate");
    assert.equal(Number(repaired.rows[0].result.balance), 84);
    assert.equal(repaired.rows[0].result.logs_held, 1);
    assert.equal(Number((await db.query(`select count(*)::int as n from public.transactions where event_key like 'campfire-log:%'`)).rows[0].n), 1);

    const broke = await db.query(`select public.nova_campfire($1, 'buy-log') as result`, [poor]);
    assert.equal(broke.rows[0].result.status, "insufficient");
    assert.equal(Number((await db.query(`select coins from public.profiles where id = $1`, [poor])).rows[0].coins), 10);

    const boss = await db.query(`select public.nova_adventure_boss($1, 'silent-film') as result`, [owner]);
    assert.equal(boss.rows[0].result.status, "quiz");
    assert.equal(boss.rows[0].result.correct_a, undefined);
    const missedBoss = await db.query(`select public.nova_adventure_boss($1, 'silent-film', 1, 1) as result`, [owner]);
    assert.equal(missedBoss.rows[0].result.status, "incorrect");
    assert.equal((await db.query(`select purchases from public.profiles where id = $1`, [owner])).rows[0].purchases["cosmetic:boss-film-slate"], undefined);
    const won = await db.query(`select public.nova_adventure_boss($1, 'silent-film', 0, 0) as result`, [owner]);
    assert.equal(won.rows[0].result.status, "applied");
    assert.equal(won.rows[0].result.cosmetic, "cosmetic:boss-film-slate");
    assert.equal(won.rows[0].result.chapter, 2);
    const again = await db.query(`select public.nova_adventure_boss($1, 'silent-film', 0, 0) as result`, [owner]);
    assert.equal(again.rows[0].result.status, "duplicate");
    assert.equal(Number((await db.query(`select count(*)::int as n from public.nova_adventure_bosses where user_id = $1`, [owner])).rows[0].n), 1);
    assert.equal(Number((await db.query(`select count(*)::int as n from public.purchases where item_id = 'cosmetic:boss-film-slate'`)).rows[0].n), 1);
    assert.equal(Number((await db.query(`select coins from public.profiles where id = $1`, [owner])).rows[0].coins), 84);

    const coinsBefore = 84;
    await db.exec(fs.readFileSync(path.join(root, "supabase/migrations/20261209180000_evening_build.sql"), "utf8"));
    assert.equal(Number((await db.query(`select coins from public.profiles where id = $1`, [owner])).rows[0].coins), coinsBefore);
    assert.equal(Number((await db.query(`select count(*)::int as n from public.transactions where user_id = $1`, [owner])).rows[0].n), 3);

    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${owner}","role":"authenticated"}', false); set role authenticated`);
    await assert.rejects(db.query(`insert into public.journal_time_capsules(user_id, note_id, prompt_a, choices_a, correct_a, prompt_b, choices_b, correct_b)
      values ($1, 'forged', 'Q', '["a","b","c","d"]', 0, 'Q', '["a","b","c","d"]', 0)`, [owner]), /permission denied|row-level security/);
    await assert.rejects(db.query(`select public.nova_time_capsule($1, 'older-note', 0, 0)`, [owner]), /permission denied/);
    await assert.rejects(db.query(`update public.profiles set coins = 100000 where id = $1`, [owner]), /financial operation required|permission denied/);
    await db.exec("reset role");
    assert.equal(Number((await db.query(`select coins from public.profiles where id = $1`, [owner])).rows[0].coins), coinsBefore);

    console.log("evening wallet postgres passed");
  } finally {
    await db.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });