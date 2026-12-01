"""Reproduce the operator dry run and cleanup against a new local PostgreSQL cluster."""
from datetime import datetime, timezone
import os
import secrets
import socket
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

import psycopg
from purge_guest_ai_usage import run_batch

ROOT = Path(__file__).resolve().parents[1]
OLD = "2015-01-01T00:00:00Z"
RECENT = "2025-01-01T00:00:00Z"
CUTOFF = datetime(2020, 1, 1, tzinfo=timezone.utc)


def run_checks(admin, options):
    admin.execute("create role anon; create role authenticated; create role service_role bypassrls")
    admin.execute((ROOT / "supabase/migrations/20260807203000_guest_ai_quota.sql").read_text())
    keys = {letter: letter * 64 for letter in "abcdef0"}
    for letter, key in keys.items():
        admin.execute("""insert into public.guest_ai_usage
          (guest_key_hash,created_at,updated_at,last_success_at,questions_reserved)
          values (%s,%s,%s,%s,%s)""",
          (key, OLD, RECENT if letter == "e" else OLD,
           CUTOFF if letter == "f" else None, int(letter == "d")))
    for letter, status, created, finalized in [
        ("a", "released", OLD, OLD), ("a", "succeeded", OLD, OLD),
        ("a", "succeeded", OLD, OLD), ("a", "released", OLD, OLD),
        ("b", "succeeded", OLD, RECENT), ("c", "reserved", OLD, None),
    ]:
        admin.execute("""insert into guest_ai_usage_events(request_id,guest_key_hash,status,created_at,finalized_at)
          values (gen_random_uuid(),%s,%s,%s,%s)""", (keys[letter], status, created, finalized))

    def counts():
        return admin.execute("""select (select count(*) from guest_ai_usage),
          (select count(*) from guest_ai_usage_events)""").fetchone()

    assert counts() == (7, 6)
    assert run_batch(admin, CUTOFF, 10, 2) == (1, 2)
    assert counts() == (7, 6), "preview must leave all rows intact"
    with psycopg.connect(**options, autocommit=True) as worker, worker.transaction():
        worker.execute("select from guest_ai_usage where guest_key_hash=%s for update", (keys["a"],))
        assert run_batch(admin, CUTOFF, 10, 2, True) == (1, 0), "skip the other worker's locked record"
    assert counts() == (6, 6)
    assert run_batch(admin, CUTOFF, 1, 2, True) == (0, 2)
    assert counts() == (6, 4), "cap an oversized owner's events without losing the parent"
    with psycopg.connect(**options, autocommit=True) as restarted:
        assert run_batch(restarted, CUTOFF, 1, 2, True) == (1, 2)
        assert run_batch(restarted, CUTOFF, 10, 10, True) == (0, 0)
    assert counts() == (5, 2)
    assert set(r[0] for r in admin.execute("select guest_key_hash from guest_ai_usage")) == {
        keys[name] for name in "bcdef"
    }, "keep unsettled, inconsistent-reservation, recent-event, recent-owner and exact-cutoff rows"


def main():
    bindir = os.environ.get("PG_BINDIR")
    initdb = str(Path(bindir) / "initdb") if bindir else shutil.which("initdb")
    pg_ctl = str(Path(bindir) / "pg_ctl") if bindir else shutil.which("pg_ctl")
    if not initdb or not pg_ctl:
        sys.exit("This local fixture requires PostgreSQL binaries with pgcrypto; optionally set PG_BINDIR.")
    with TemporaryDirectory(prefix="nova-retention-") as temp:
        cluster = Path(temp, "db")
        password = secrets.token_hex(32)
        pwfile = Path(temp, "pwfile")
        pwfile.write_text(password + "\n")
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        subprocess.run([initdb, "-D", str(cluster), "-U", "postgres", "-A", "scram-sha-256",
                        "--pwfile", str(pwfile), "--no-locale", "-E", "UTF8"],
                       check=True, stdout=subprocess.DEVNULL)
        startup = subprocess.run([pg_ctl, "-D", str(cluster), "-l", str(Path(temp, "postgres.log")), "-o",
                        f"-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p {port}",
                        "-w", "start"], stdout=subprocess.DEVNULL)
        if startup.returncode:
            raise RuntimeError(Path(temp, "postgres.log").read_text())
        try:
            options = dict(host="127.0.0.1", port=port, dbname="postgres", user="postgres", password=password)
            with psycopg.connect(**options, autocommit=True) as db:
                run_checks(db, options)
            service_file = Path(temp, "pg_service.conf")
            service_file.write_text(f"[fixture]\nhost=127.0.0.1\nport={port}\ndbname=postgres\nuser=postgres\npassword={password}\n")
            output = subprocess.check_output([sys.executable, str(ROOT / "scripts/purge_guest_ai_usage.py"),
                "--service", "fixture", "--cutoff", CUTOFF.isoformat()], text=True,
                env={**os.environ, "PGSERVICEFILE": str(service_file)})
            assert output.strip() == "dry run: 0 guest quota records, 0 usage events"
            with psycopg.connect(**options, autocommit=True) as db:
                db.execute("create table privacy_hold(id text references guest_ai_usage(guest_key_hash) on delete cascade)")
                try:
                    run_batch(db, CUTOFF, apply=True)
                except ValueError as error:
                    assert "relationships have changed" in str(error)
                else:
                    raise AssertionError("schema drift must block cleanup")
            print("PASS PostgreSQL guest usage preview, cutoff boundaries, reservations, lock exclusion, bounded cascade and restart")
        finally:
            subprocess.run([pg_ctl, "-D", str(cluster), "-m", "fast", "-w", "stop"],
                           check=True, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
