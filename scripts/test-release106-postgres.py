"""Isolated real PostgreSQL regression for the exact release migration chain."""
from concurrent.futures import ThreadPoolExecutor
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from threading import Barrier
import uuid
import psycopg

ROOT = Path(__file__).resolve().parents[1]
spec = spec_from_file_location("quest_pg", ROOT / "scripts/test-daily-quest-concurrent-postgres.py")
fixture = module_from_spec(spec)
spec.loader.exec_module(fixture)
OWNER, PEER = fixture.OWNER, fixture.PEER


def rpc(db, name, *args):
    return db.execute("select " + name + "(" + ",".join("%s" for _ in args) + ")", args).fetchone()[0]


def race(options, name, *args):
    barrier = Barrier(6)

    def worker(_):
        with psycopg.connect(**options, autocommit=True) as db:
            db.execute("set role service_role")
            barrier.wait(10)
            return rpc(db, name, *args)

    with ThreadPoolExecutor(max_workers=6) as workers:
        return list(workers.map(worker, range(6)))


def apply(db, path):
    db.execute((ROOT / path).read_text())


def run():
    with fixture.postgres() as options, psycopg.connect(**options, autocommit=True) as db:
        db.execute("""
          create role anon; create role authenticated; create role service_role bypassrls;
          create schema auth;
          create table auth.users(id uuid primary key, is_anonymous boolean not null default false);
          create function auth.jwt() returns jsonb language sql stable as $$
            select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
          create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
          grant usage on schema auth to authenticated, service_role;
          create table public.profiles(id uuid primary key references auth.users, username text,
                                coins bigint, updated_at timestamptz, purchases jsonb);
          grant select, update on profiles to service_role;
        """)
        db.execute("insert into auth.users(id) values (%s),(%s)", (OWNER, PEER))
        db.execute("insert into profiles(id,coins) select id,13000 from auth.users")
        journal = next((ROOT / "supabase/migrations").glob("*_private_journal_notes.sql"))
        apply(db, journal.relative_to(ROOT))
        for name in ("staging-wallet-hardening-phase2.sql", "staging-wallet-hardening-phase3.sql",
                     "staging-daily-quests.sql", "verified-coin-redemption.sql", "verified-coin-redemption-catalog.sql",
                     "verified-night-studio.sql", "verified-quiz-island-xp.sql"):
            apply(db, "scripts/" + name)

        assert rpc(db, "nova_night_studio_reward", OWNER, "photo-1")["status"] == "note_pending"
        db.execute("insert into journal_notes(user_id,id,title) values (%s,'night-studio-photo-1','Portrait')", (OWNER,))
        claims = race(options, "nova_night_studio_reward", OWNER, "photo-1")
        assert sorted(r["status"] for r in claims) == ["applied"] + ["duplicate"] * 5, claims
        assert all(r["balance"] == 13008 for r in claims)
        assert rpc(db, "nova_night_studio_reward", OWNER, "photo-1")["status"] == "duplicate"
        assert rpc(db, "nova_night_studio_reward", PEER, "photo-1")["status"] == "note_pending"
        assert db.execute("select count(*) from journal_notes").fetchone()[0] == 1

        offer = rpc(db, "nova_wallet_offer", OWNER)
        item = offer["itemId"]
        price = offer["discountedCoinPrice"]
        assert rpc(db, "nova_wallet_buy", OWNER, item, price - 1)["status"] == "price_changed"
        purchases = race(options, "nova_wallet_buy", OWNER, item, price)
        assert sorted(r["status"] for r in purchases) == ["applied"] + ["owned"] * 5
        assert all(r["balance"] == 13008-price for r in purchases)
        with psycopg.connect(**options, autocommit=True) as reopened:
            reopened.execute("set role service_role")
            assert rpc(reopened, "nova_wallet_buy", OWNER, item, price)["status"] == "owned"
        assert db.execute("select item_id from purchases where user_id=%s", (OWNER,)).fetchall() == [(item,)]

        db.execute("update profiles set island_xp=149 where id=%s", (OWNER,))
        db.execute("""insert into nova_verified_quiz_bank(topic_id,prompt,choices,correct_index,enabled)
          select 'fixture','Test question '||n,array['a','b','c','d'],1,true from generate_series(1,20)n""")
        reply = rpc(db, "nova_begin_verified_quiz", OWNER, "fixture", uuid.uuid4())
        for step in range(1, 21):
            choice = db.execute("select correct_index from nova_verified_quiz_questions where id=%s", (reply["question_id"],)).fetchone()[0]
            args = OWNER, reply["attempt_id"], reply["question_id"], choice
            if step == 20:
                answers = race(options, "nova_claim_quiz_reward", *args)
                assert sorted(a["status"] for a in answers) == ["answered"] + ["duplicate"] * 5
                assert all(a["next"]["island_quiz_xp"] == 90 for a in answers)
                reply = answers[0]["next"]
            else:
                reply = rpc(db, "nova_claim_quiz_reward", *args)["next"]
        assert rpc(db, "nova_quiz_current", OWNER, reply["attempt_id"])["island_quiz_xp"] == 90
        assert db.execute("select island_level,island_xp from profiles where id=%s", (OWNER,)).fetchone() == (2, 89)
        assert db.execute("select coins,island_xp from profiles where id=%s", (PEER,)).fetchone() == (13000, 0)
        assert not db.execute("select has_function_privilege('authenticated','nova_night_studio_reward(uuid,text)','execute')").fetchone()[0]
        assert not db.execute("select has_function_privilege('authenticated','nova_wallet_buy(uuid,text,bigint)','execute')").fetchone()[0]
        expected = next(q["rewardCoins"] for q in rpc(db, "nova_daily_quests", OWNER, None)["quests"] if q["id"] == "quiz_correct_10")
        quest = rpc(db, "nova_daily_quests", OWNER, "quiz_correct_10")
        assert quest["status"] == "applied" and quest["coins_awarded"] == expected
        assert rpc(db, "nova_daily_quests", OWNER, "quiz_correct_10")["status"] == "duplicate"
        print(f"PASS isolated PostgreSQL concurrent rewards 13000→13008, Shop {13008}→{13008-price}, XP 149/1→89/2, quest +{expected} once; peer unchanged")


if __name__ == "__main__":
    run()
