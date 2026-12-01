"""Use independent PostgreSQL sessions in the existing disposable Journal fixture.

Requires the same QA_PG_BIN, psycopg and Playwright setup as
test-journal-browser-postgres.py. No network configuration or credentials are read.
"""
from concurrent.futures import ThreadPoolExecutor
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from threading import Barrier

import psycopg

SCRIPTS = Path(__file__).resolve().parent
spec = spec_from_file_location("journal_fixture", SCRIPTS / "test-journal-browser-postgres.py")
fixture = module_from_spec(spec)
spec.loader.exec_module(fixture)


def race(options, role, sql, params):
    start = Barrier(6)

    def worker(_):
        with psycopg.connect(**options, autocommit=True) as connection:
            connection.execute(f"set role {role}")
            if role == "authenticated":
                connection.execute("select set_config('request.jwt.claims',%s,false)",
                                   ('{"sub":"' + fixture.OWNER + '"}',))
            start.wait(timeout=10)
            try:
                return connection.execute(sql, params).fetchone()[0]
            except psycopg.errors.UniqueViolation:
                # Older quiz DBs check the receipt before taking the daily row lock.
                # The client repeats the *same* event after a conflict.
                return connection.execute(sql, params).fetchone()[0]

    with ThreadPoolExecutor(max_workers=6) as pool:
        return list(pool.map(worker, range(6)))


def run():
    migrations = SCRIPTS.parent / "supabase" / "migrations"
    with fixture.postgres() as options, psycopg.connect(**options, autocommit=True) as db:
        db.execute("""
            create table profiles(id uuid primary key references auth.users, coins bigint,
                                  updated_at timestamptz, purchases jsonb);
            grant select, update on profiles to service_role;
            insert into profiles(id,coins) select id,37 from auth.users;
        """)
        db.execute((migrations / "20260818_server_quiz_economy.sql").read_text())
        db.execute((migrations / "20261201060000_retire_discovery_rewards.sql").read_text())
        for name in ("staging-wallet-hardening-phase2.sql", "staging-wallet-hardening-phase3.sql"):
            db.execute((SCRIPTS / name).read_text())
        for kind in ("correct", "perfect"):
            results = race(options, "authenticated", "select reason from nova_claim_quiz_reward(%s,%s,%s)",
                           ("fixture", kind, "one-" + kind))
            assert sorted(results) == ["awarded"] + ["duplicate"] * 5, results
        assert db.execute("select sum(actual_coins) from economy_reward_events").fetchone()[0] == 55
        db.execute("""insert into nova_verified_quiz_bank(topic_id,prompt,choices,correct_index,enabled)
                     select 'fixture','Test question '||n,array['a','b','c','d'],1,true from generate_series(1,20)n""")
        attempt = db.execute("select nova_begin_verified_quiz(%s,'fixture',gen_random_uuid())", (fixture.OWNER,)).fetchone()[0]
        question, choice = db.execute(
            "select id,correct_index from nova_verified_quiz_questions where attempt_id=%s and step=1",
            (attempt["attempt_id"],)).fetchone()
        results = race(options, "service_role", "select nova_claim_quiz_reward(%s,%s,%s,%s)->>'status'",
                       (fixture.OWNER, attempt["attempt_id"], question, choice))
        assert sorted(results) == ["answered"] + ["duplicate"] * 5, results
        assert db.execute("select count(*),sum(amount) from transactions").fetchone() == (1,5)
        assert db.execute("select coins from profiles order by id").fetchall() == [(97,), (37,)]
        print("PASS 18 concurrent legacy and verified quiz claims across real PostgreSQL connections: "
              "one answer, one daily perfect and one verified credit; peer balance intact")


if __name__ == "__main__":
    run()
