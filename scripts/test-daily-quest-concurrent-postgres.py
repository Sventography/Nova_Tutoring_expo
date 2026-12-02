"""Exercise shipped quest SQL across independent disposable PostgreSQL sessions.

Requires psycopg 3 and QA_PG_BIN pointing to initdb/pg_ctl. Run unprivileged.
No hosted configuration, customer data, tokens or payment services are used.
"""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from threading import Barrier
import json
import os
import secrets
import socket
import subprocess
import tempfile
import uuid

import psycopg

ROOT = Path(__file__).resolve().parents[1]
OWNER = "00000000-0000-4000-8000-000000000001"
PEER = "00000000-0000-4000-8000-000000000002"


@contextmanager
def postgres():
    binaries = Path(os.environ["QA_PG_BIN"]).resolve()
    with tempfile.TemporaryDirectory(prefix="nova-quest-pg-") as directory:
        data = Path(directory) / "data"
        password = secrets.token_urlsafe(32)
        password_file = Path(directory) / "password"
        password_file.write_text(password)
        with socket.socket() as candidate:
            candidate.bind(("127.0.0.1", 0))
            port = candidate.getsockname()[1]
        subprocess.run([binaries / "initdb", "-D", data, "-U", "postgres", "-A", "scram-sha-256",
                        "--pwfile", password_file, "--no-locale", "--encoding=UTF8"],
                       check=True, stdout=subprocess.DEVNULL)
        ctl = [binaries / "pg_ctl", "-D", data, "-w"]
        log = Path(directory) / "postgres.log"
        started = subprocess.run([*ctl, "start", "-l", log, "-o",
                                  f"-h 127.0.0.1 -p {port} -c unix_socket_directories=''"],
                                 stdout=subprocess.DEVNULL)
        if started.returncode:
            raise RuntimeError(log.read_text())
        try:
            yield dict(host="127.0.0.1", port=port, user="postgres", password=password, dbname="postgres")
        finally:
            subprocess.run([*ctl, "stop", "-m", "fast"], check=True, stdout=subprocess.DEVNULL)


def status(db, claim=None, owner=OWNER):
    return db.execute("select public.nova_daily_quests(%s,%s)", (owner, claim)).fetchone()[0]


def race(options, claim):
    gate = Barrier(6)

    def worker(_):
        with psycopg.connect(**options, autocommit=True) as db:
            db.execute("set role service_role")
            gate.wait(timeout=10)
            return status(db, claim)

    with ThreadPoolExecutor(max_workers=6) as workers:
        return list(workers.map(worker, range(6)))


def complete_verified_quiz(db):
    """Answer real shuffled server questions; no caller-supplied score/completion."""
    result = db.execute("select nova_begin_verified_quiz(%s,'fixture',%s)",
                        (OWNER, uuid.uuid4())).fetchone()[0]
    assert result["status"] == "question", result
    while result["status"] == "question":
        question = result
        # Only the test administrator sees the private answer key.
        choice = db.execute("select correct_index from nova_verified_quiz_questions where id=%s",
                            (question["question_id"],)).fetchone()[0]
        result = db.execute("select nova_claim_quiz_reward(%s,%s,%s,%s)",
                            (OWNER, question["attempt_id"], question["question_id"], choice)).fetchone()[0]
        assert result["status"] == "answered", result
        result = result["next"]
    assert result["status"] == "complete" and result["correct_count"] == 20, result


def run():
    with postgres() as options, psycopg.connect(**options, autocommit=True) as db:
        db.execute("""
          create role anon; create role authenticated; create role service_role bypassrls;
          create schema auth;
          create table auth.users(id uuid primary key, is_anonymous boolean not null default false);
          create function auth.jwt() returns jsonb language sql stable as $$
            select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
          create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
          grant usage on schema auth to authenticated, service_role;
          create table profiles(id uuid primary key references auth.users, username text,
                                coins bigint, updated_at timestamptz, purchases jsonb);
          grant select, update on profiles to service_role;
        """)
        db.execute("insert into auth.users(id) values (%s),(%s)", (OWNER, PEER))
        db.execute("insert into profiles(id,coins) select id,37 from auth.users")
        for name in ("staging-wallet-hardening-phase2.sql", "staging-wallet-hardening-phase3.sql",
                     "staging-daily-quests.sql"):
            db.execute((ROOT / "scripts" / name).read_text())
        db.execute("""insert into nova_verified_quiz_bank(topic_id,prompt,choices,correct_index,enabled)
          select 'fixture','Test question '||n,array['a','b','c','d'],1,true from generate_series(1,20)n""")

        db.execute("set role service_role")
        initial = status(db)
        assert initial["balance"] == 37
        for quest in initial["quests"]:
            result = status(db, quest["id"])
            assert result["status"] == "incomplete" and result["coins_awarded"] == 0
            assert result["balance"] == 37
        assert status(db, "bonus")["status"] == "incomplete"
        db.execute("reset role")
        assert db.execute("select count(*) from transactions").fetchone()[0] == 0
        for _ in range(max(q["target"] for q in initial["quests"] if q["id"] != "quiz_correct_10")):
            complete_verified_quiz(db)

        db.execute("set role service_role")
        completed = status(db)
        assert all(q["progress"] == q["target"] for q in completed["quests"])
        before = completed["balance"]
        quest = completed["quests"][0]
        results = race(options, quest["id"])
        assert sorted(r["status"] for r in results) == ["applied"] + ["duplicate"] * 5, results
        after = before + quest["rewardCoins"]
        assert sum(r["coins_awarded"] for r in results) == quest["rewardCoins"]
        assert all(r["balance"] == after for r in results)

        # The first response is discarded after commit. Retrying and reopening
        # across independent sessions must recover the same claim, never a credit.
        with psycopg.connect(**options, autocommit=True) as reopened:
            reopened.execute("set role service_role")
            retry = status(reopened, quest["id"])
            assert retry["status"] == "duplicate" and retry["coins_awarded"] == 0
            assert retry["balance"] == after
            persisted = status(reopened)
            assert persisted["quests"][0]["claimed"] is True and persisted["balance"] == after
            peer = status(reopened, quest["id"], PEER)
            assert peer["status"] == "incomplete" and peer["balance"] == 37

        # Force failure at the last statement after the wallet mutation. Both
        # ledger credit and balance must roll back along with the claim receipt.
        next_quest = completed["quests"][1]
        db.execute("reset role")
        db.execute("""create function reject_fixture_claim() returns trigger language plpgsql as $$
          begin raise exception 'fixture interrupted transaction'; end; $$;
          create trigger reject_fixture_claim before insert on nova_daily_quest_claims
          for each row execute function reject_fixture_claim();""")
        count = db.execute("select count(*) from transactions").fetchone()[0]
        db.execute("set role service_role")
        try:
            status(db, next_quest["id"])
            raise AssertionError("Expected forced transaction failure")
        except psycopg.errors.RaiseException as error:
            assert "fixture interrupted transaction" in str(error)
        assert status(db)["balance"] == after
        assert status(db)["quests"][1]["claimed"] is False
        db.execute("reset role")
        assert db.execute("select count(*) from transactions").fetchone()[0] == count
        db.execute("drop trigger reject_fixture_claim on nova_daily_quest_claims")
        db.execute("set role service_role")
        second = status(db, next_quest["id"])
        assert second["status"] == "applied" and second["balance"] == after + next_quest["rewardCoins"]
        third = status(db, completed["quests"][2]["id"])
        assert third["status"] == "applied"
        bonus_results = race(options, "bonus")
        assert sorted(r["status"] for r in bonus_results) == ["applied"] + ["duplicate"] * 5
        assert sum(r["coins_awarded"] for r in bonus_results) == 40
        final = status(db)
        assert final["balance"] == before + sum(q["rewardCoins"] for q in completed["quests"]) + 40
        assert final["bonusClaimed"] and all(q["claimed"] for q in final["quests"])
        db.execute("reset role")
        assert db.execute("select coins from profiles where id=%s", (PEER,)).fetchone()[0] == 37
        assert db.execute("select count(*) from nova_daily_quest_claims where user_id=%s", (OWNER,)).fetchone()[0] == 4

        # An ordinary signed-in DB role cannot call the service operation or
        # read/write private quest claims, even if it supplies another user ID.
        for role in ("authenticated", "anon"):
            db.execute(f"set role {role}")
            for statement, params in (("select nova_daily_quests(%s,null)", (OWNER,)),
                                      ("select * from nova_daily_quest_claims", None)):
                try:
                    db.execute(statement, params)
                    raise AssertionError("Private operation unexpectedly accessible")
                except psycopg.errors.InsufficientPrivilege:
                    pass
            db.execute("reset role")
        print(json.dumps({"result": "PASS", "initial_balance": 37, "after_verified_quizzes": before,
                          "first_quest_reward": quest["rewardCoins"], "after_quest": after,
                          "after_all_quests_and_bonus": final["balance"], "peer_balance": 37,
                          "parallel_claims": 12, "claim_receipts": 4,
                          "verified": ["incomplete", "atomic rollback", "duplicate", "lost response retry",
                                       "reopen", "independent connections", "peer isolation", "private ACL"]}))


if __name__ == "__main__":
    run()
