"""Run the exported Journal with a disposable PostgreSQL database and synthetic auth.

Set QA_EXPORT to a local staging-configured export, QA_CHROMIUM to Chromium and
QA_PG_BIN to a PostgreSQL bin directory containing initdb/pg_ctl. Requires
Playwright and psycopg 3. Run unprivileged. All browser traffic is intercepted
except the loopback export. Journal requests execute the shipped SQL as the
authenticated role, through a small Playwright adapter in place of PostgREST.
"""
from contextlib import contextmanager
import importlib.util
import json
import os
import secrets
import socket
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from browser_export import exported_site

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("local_auth", Path(__file__).with_name("test-account-switch-browser.py"))
auth = importlib.util.module_from_spec(spec)
spec.loader.exec_module(auth)
OWNER = "00000000-0000-4000-8000-000000000001"
OTHER = "00000000-0000-4000-8000-000000000002"
KEY = "@nova/journal/v1/user/" + OWNER
NOTES_PATH = "/rest/v1/journal_notes"
MUTATION_PATH = "/rest/v1/rpc/nova_apply_journal_mutation"
MIGRATIONS = [
    "20261125003000_journal_notes_owner_only.sql",
    "20261125010000_private_journal_notes.sql",
    "20261201030000_journal_mutation_cursors.sql",
    "20261201031000_journal_mutation_identity.sql",
    "20261201032000_journal_conditional_writes.sql",
]


@contextmanager
def postgres():
    binaries = Path(os.environ["QA_PG_BIN"]).resolve()
    with tempfile.TemporaryDirectory(prefix="nova-journal-pg-") as directory:
        data = Path(directory) / "data"
        passwd = secrets.token_urlsafe(32)
        pwfile = Path(directory) / "pgpassword"
        pwfile.write_text(passwd)
        with socket.socket() as candidate:
            candidate.bind(("127.0.0.1", 0))
            port = candidate.getsockname()[1]
        subprocess.run([binaries / "initdb", "-D", data, "-U", "postgres", "-A", "scram-sha-256", "--pwfile", pwfile,
                        "--no-locale", "--encoding=UTF8"], check=True, stdout=subprocess.DEVNULL)
        ctl = [binaries / "pg_ctl", "-D", data, "-w"]
        log = Path(directory) / "postgres.log"
        start = subprocess.run([*ctl, "start", "-l", log, "-o",
                                f"-h 127.0.0.1 -p {port} -c unix_socket_directories=''"], stdout=subprocess.DEVNULL)
        if start.returncode:
            raise RuntimeError(log.read_text())
        try:
            params = dict(host="127.0.0.1", port=port, user="postgres", password=passwd, dbname="postgres")
            with psycopg.connect(**params, autocommit=True) as db:
                db.execute("""
                    create role anon; create role authenticated; create role service_role bypassrls;
                    create schema auth; create table auth.users(id uuid primary key);
                    create function auth.jwt() returns jsonb language sql stable as $$
                      select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
                    create function auth.uid() returns uuid language sql stable as $$
                      select (auth.jwt()->>'sub')::uuid $$;
                    grant usage on schema auth to authenticated;
                """)
                db.execute("insert into auth.users values (%s),(%s)", (OWNER, OTHER))
                for name in MIGRATIONS:
                    db.execute((ROOT / "supabase/migrations" / name).read_text())
                # Test-only audit independent of the adapter counts even redundant writes.
                db.execute("""
                    create schema fixture;
                    create table fixture.writes(owner uuid, note_id text, operation text);
                    create function fixture.observe() returns trigger language plpgsql security definer set search_path='' as $$
                    begin
                      insert into fixture.writes values(coalesce(new.user_id,old.user_id),coalesce(new.id,old.id),tg_op);
                      return null;
                    end; $$;
                    create trigger observe after insert or update or delete on public.journal_notes
                      for each row execute function fixture.observe();
                """)
            yield params
        finally:
            subprocess.run([*ctl, "stop", "-m", "fast"], check=True, stdout=subprocess.DEVNULL)


@contextmanager
def signed_sql(params, owner):
    with psycopg.connect(**params, row_factory=dict_row) as db:
        db.execute("set local role authenticated")
        db.execute("select set_config('request.jwt.claims',%s,true)", (json.dumps({"sub": owner}),))
        yield db


class JournalAdapter(auth.LocalAuth):
    def __init__(self, origin, params):
        super().__init__(origin)
        self.params = params
        self.mode = "offline"
        self.held = None
        self.accepted_id = None
        self.rpc_results = []

    def route(self, route):
        request = route.request
        url = urlsplit(request.url)
        if (url.hostname != auth.STAGING_HOST or url.path not in (NOTES_PATH, MUTATION_PATH)
                or request.method == "OPTIONS"):
            return super().route(route)
        headers = {"Access-Control-Allow-Origin": self.origin, "Access-Control-Allow-Headers": "*"}

        def reply(data, status=200):
            return route.fulfill(status=status, content_type="application/json", headers=headers,
                                 body=json.dumps(data, default=lambda stamp: stamp.isoformat()))

        token = request.headers.get("authorization", "").removeprefix("Bearer ")
        user = self.sessions.get(token)
        if not user:
            return reply({"message": "Sign in"}, 401)
        if self.mode == "offline":
            return reply({"message": "offline fixture"}, 503)
        with signed_sql(self.params, user["id"]) as db:
            if url.path == MUTATION_PATH:
                assert request.method == "POST"
                payload = request.post_data_json
                args = {**payload, "p_note": Jsonb(payload["p_note"]) if payload["p_note"] is not None else None}
                expected_arg = ""
                if "p_expected" in args:
                    args["p_expected"] = Jsonb(args["p_expected"])
                    expected_arg = ",%(p_expected)s"
                result = db.execute("""select public.nova_apply_journal_mutation(
                    %(p_owner)s,%(p_client)s,%(p_sequence)s,%(p_mutation)s,%(p_op)s,%(p_id)s,%(p_note)s"""
                    + expected_arg + ") as result", args).fetchone()["result"]
            else:
                assert request.method == "GET"
                query = parse_qs(url.query)
                assert query["user_id"] == ["eq." + user["id"]]
                note_id = query.get("id", [None])[0]
                statement = "select id,title,subject,body,pinned,created_at,updated_at from public.journal_notes where user_id=%s"
                args = [user["id"]]
                if note_id:
                    operator = note_id[:3]
                    assert operator in {"eq.", "gt."}
                    statement += " and id=%s" if operator == "eq." else " and id>%s"
                    args.append(note_id[3:])
                statement += " order by id limit %s offset %s"
                args.extend([int(query.get("limit", [200])[0]), int(query.get("offset", [0])[0])])
                rows = db.execute(statement, args).fetchall()
        # The transaction has committed before either interrupted response below.
        if url.path == MUTATION_PATH:
            self.rpc_results.append((payload["p_id"], payload["p_op"], result["status"],
                                     payload["p_client"], payload["p_sequence"], payload["p_mutation"]))
            if result["status"] == "applied":
                self.accepted_id = payload["p_id"]
                if self.mode == "lose-write":
                    self.held = route
                    return
            return reply(result)
        if self.mode == "lose-read" and self.accepted_id and not self.held:
            self.held = route
            return
        if "vnd.pgrst.object" in request.headers.get("accept", ""):
            return reply(rows[0] if rows else None)
        return reply(rows)


@contextmanager
def open_journal(chromium, profile, service, session):
    # Closing a persistent context terminates Chromium; the next process uses the same profile.
    ctx = chromium.launch_persistent_context(str(profile), executable_path=os.environ["QA_CHROMIUM"],
                                             service_workers="block", reduced_motion="reduce")
    try:
        ctx.route("**/*", service.route)
        ctx.route_web_socket("**/*", lambda ws: ws.close())
        serialized_session = json.dumps(json.dumps(session))
        ctx.add_init_script(f"localStorage.setItem('nova.supabase.auth.v3',{serialized_session});")
        page = ctx.pages[0]
        page.set_default_timeout(12_000)
        welcome = page.get_by_text("Maybe Later", exact=True)
        page.add_locator_handler(welcome, lambda: welcome.click())
        page.goto(service.origin + "/journal", wait_until="domcontentloaded")
        expect(page.get_by_role("button", name="New note", exact=True)).to_be_visible()
        yield page
    finally:
        if service.held is not None:
            # Disconnect the parked response on shutdown without sending a successful reply.
            service.mode = "offline"
            service.held.abort("connectionreset")
            service.held = None
        ctx.close()


def save_note(page, title):
    page.get_by_role("button", name="New note", exact=True).click()
    page.get_by_label("Note title").fill(title)
    page.get_by_label("Note body").fill("Synthetic original text")
    page.get_by_role("button", name="Save note", exact=True).click()


def wait_for_hold(page, service):
    deadline = time.monotonic() + 12
    while not service.held:
        assert time.monotonic() < deadline, "browser did not reach the interrupted Journal response"
        page.wait_for_timeout(20)


def run():
    with (
        postgres() as params,
        psycopg.connect(**params, autocommit=True) as observer,
        exported_site() as origin,
        tempfile.TemporaryDirectory(prefix="nova-journal-browser-") as profile,
        sync_playwright() as playwright,
    ):
        service = JournalAdapter(origin, params)
        session = service.session({
            "id": OWNER, "email": "journal@example.invalid", "role": "authenticated",
            "aud": "authenticated", "user_metadata": {"username": "JournalFixture"},
            "app_metadata": {"provider": "email", "providers": ["email"]},
        })

        def browser():
            return open_journal(playwright.chromium, profile, service, session)

        def pending(page):
            return page.evaluate("key => JSON.parse(localStorage.getItem(key)).pending", KEY)

        def operations(owner, note_id):
            rows = observer.execute("""
                select operation,count(*) from fixture.writes where owner=%s and note_id=%s group by operation
            """, (owner, note_id)).fetchall()
            return dict(rows)

        def body(owner, note_id):
            row = observer.execute("select body from journal_notes where user_id=%s and id=%s",
                                   (owner, note_id)).fetchone()
            return row[0] if row else None

        def seed_other(note_id):
            with signed_sql(params, OTHER) as second_account:
                second_account.execute("""
                    insert into journal_notes(user_id,id,title,body) values(%s,%s,'Private to B','Other account text')
                """, (OTHER, note_id))

        with browser() as page:
            save_note(page, "Offline note")
            page.wait_for_function("key => JSON.parse(localStorage.getItem(key))?.pending[0]?.mutation", arg=KEY)
            offline_id = pending(page)[0]["id"]
            assert operations(OWNER, offline_id) == {} and body(OWNER, offline_id) is None

        seed_other(offline_id)
        service.mode = "lose-read"
        with browser() as page:
            wait_for_hold(page, service)
            assert pending(page)[0]["awaitingRead"] is True
            assert operations(OWNER, offline_id) == {"INSERT": 1}
            assert body(OWNER, offline_id) == "Synthetic original text"

        with signed_sql(params, OWNER) as peer:
            # Same note ID exists for both users. This unscoped query tests the database's RLS.
            visible = peer.execute("select user_id from journal_notes where id=%s", (offline_id,)).fetchall()
            assert [str(row["user_id"]) for row in visible] == [OWNER]
            peer.execute("update journal_notes set body='Changed on second device' where user_id=%s and id=%s",
                         (OWNER, offline_id))

        service.mode = "visible"
        with browser() as page:
            expect(page.get_by_text("Changed on second device", exact=True)).to_be_visible()
            assert pending(page) == [] and operations(OWNER, offline_id) == {"INSERT": 1, "UPDATE": 1}
            assert body(OWNER, offline_id) == "Changed on second device"
            assert body(OTHER, offline_id) == "Other account text"
            expect(page.get_by_text("Private to B", exact=True)).to_have_count(0)

            service.mode = "lose-write"
            save_note(page, "Peer-deleted note")
            wait_for_hold(page, service)
            change = pending(page)[0]
            deleted_id = service.accepted_id
            assert change["id"] == deleted_id and not change.get("awaitingRead")
            assert operations(OWNER, deleted_id) == {"INSERT": 1}

        seed_other(deleted_id)
        with signed_sql(params, OWNER) as peer:
            peer.execute("delete from journal_notes where user_id=%s and id=%s", (OWNER, deleted_id))

        service.mode = "visible"
        with browser() as page:
            page.wait_for_function("key => JSON.parse(localStorage.getItem(key))?.pending.length === 0", arg=KEY)
            expect(page.get_by_text("Peer-deleted note", exact=True)).to_have_count(0)
            assert body(OWNER, deleted_id) is None
            assert operations(OWNER, deleted_id) == {"INSERT": 1, "DELETE": 1}
            assert body(OTHER, deleted_id) == "Other account text"
            assert operations(OTHER, deleted_id) == {"INSERT": 1}
            attempts = [event for event in service.rpc_results if event[:2] == (deleted_id, "save")]
            assert [entry[2] for entry in attempts] == ["applied", "replayed"]
            assert attempts[0][3:] == attempts[1][3:]
            assert (deleted_id, "confirm", "replayed", *attempts[0][3:]) in service.rpc_results
            assert observer.execute("select count(*) from journal_mutation_cursors").fetchone()[0] == 1

        # A first edit that could not reach the DB must not overwrite another
        # device's edit after the app closes and reconnects.
        with browser() as page:
            service.mode = "offline"
            page.get_by_role("button", name="Edit", exact=True).click()
            page.get_by_label("Note body").fill("Local offline edit")
            page.get_by_role("button", name="Save note", exact=True).click()
            page.wait_for_function("key => JSON.parse(localStorage.getItem(key))?.pending[0]?.mutation", arg=KEY)
            assert body(OWNER, offline_id) == "Changed on second device"

        with signed_sql(params, OWNER) as peer:
            peer.execute("update journal_notes set body='Different edit during disconnection' where id=%s",
                         (offline_id,))
        service.mode = "visible"
        with browser() as page:
            expect(page.get_by_text("Local changes to review", exact=True)).to_be_visible()
            expect(page.get_by_text("Local offline edit", exact=True)).to_be_visible()
            expect(page.get_by_text("Different edit during disconnection", exact=True)).to_be_visible()
            assert operations(OWNER, offline_id) == {"INSERT": 1, "UPDATE": 2}
            assert body(OWNER, offline_id) == "Different edit during disconnection"
            assert body(OTHER, offline_id) == "Other account text"
            page.get_by_role("button", name="Save as a separate note", exact=True).click()
            page.wait_for_function("key => JSON.parse(localStorage.getItem(key))?.pending.length === 0", arg=KEY)
            # The pending queue is already empty before the click is processed, so the wait
            # above can pass before the copy is queued. Poll with page.wait_for_timeout so the
            # Playwright route handler (which executes the SQL) keeps running in the meantime.
            deadline = time.monotonic() + 15
            while observer.execute("select count(*) from journal_notes where user_id=%s and body='Local offline edit'",
                                   (OWNER,)).fetchone()[0] != 1 and time.monotonic() < deadline:
                page.wait_for_timeout(100)
            assert observer.execute("select count(*) from journal_notes where user_id=%s and body='Local offline edit'",
                                    (OWNER,)).fetchone()[0] == 1
            assert body(OWNER, offline_id) == "Different edit during disconnection"

        print("PASS exported Chromium Journal and real PostgreSQL: offline save, held confirmation, "
              "cold restarts, peer edit and deletion, exact-nonce replay, stale edit review and RLS isolation.")


if __name__ == "__main__":
    run()
