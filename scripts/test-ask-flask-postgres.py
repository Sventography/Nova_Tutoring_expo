"""Exercise both Flask Ask aliases and privacy routes on a disposable PostgreSQL cluster.

Set QA_PG_BIN as for test-journal-browser-postgres.py. The synthetic identity, LLM
and quota providers never leave the process. Each PostgREST-shaped memory call gets
a new PostgreSQL transaction as the actual service role.
"""
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
import json
import os
from pathlib import Path
import runpy
import sys
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import urlsplit
from uuid import uuid4

import psycopg
from psycopg.rows import dict_row
import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
with patch.dict(os.environ, {}, clear=True), patch.dict(sys.modules, {"dotenv": None}):
    import server as api

fixture = runpy.run_path(str(Path(__file__).with_name("test-journal-browser-postgres.py")))
A, B = fixture["OWNER"], fixture["OTHER"]
NEW = "20261201080000_atomic_ask_turn.sql"
DISCLOSURE = "ask-openai-v1"


def exercise(params):
    flags = {}
    posted = []
    memory_limit = 4

    def sql(statement, args=(), *, as_service=True):
        with psycopg.connect(**params, row_factory=dict_row) as db:
            if as_service:
                db.execute("set local role service_role")
            cursor = db.execute(statement, args)
            return cursor.fetchall() if cursor.description else []

    with psycopg.connect(**params, autocommit=True) as db:
        for name in ["20261201000000_ask_memory_storage.sql", "20261201000100_ask_disclosure_consent.sql",
                     "20261201000110_trim_ask_memory.sql", NEW]:
            db.execute((ROOT / "supabase/migrations" / name).read_text())
        for role in ["anon", "authenticated"]:
            db.execute("set role " + role)
            for statement in ["select * from nova_ask_write_receipts", "select nova_begin_ask_clear(gen_random_uuid())",
                              "select nova_save_ask_turn(null,null,null,now(),'x','y',2)"]:
                try:
                    db.execute(statement)
                except psycopg.errors.InsufficientPrivilege:
                    pass
                else:
                    raise AssertionError((role, statement))
            db.execute("reset role")

    def transport(_session, method, url, **kw):
        method = method.upper()
        assert urlsplit(url).hostname == "db.invalid"
        table = urlsplit(url).path.rsplit("/", 1)[-1]
        data = kw.get("json", {})
        query = kw.get("params", {})
        assert kw.get("headers", {}).get("apikey") == "local-service"
        owner_filter = query.get("user_id", "").removeprefix("eq.")
        if table == "nova_ai_consents" and method == "GET":
            value = sql("select disclosure_version,memory_revision from nova_ai_consents where user_id=%s", [owner_filter])
        elif table == "nova_ai_consents" and method == "POST":
            sql("""insert into nova_ai_consents(user_id,disclosure_version) values(%s,%s)
                   on conflict(user_id) do update set disclosure_version=excluded.disclosure_version""",
                [data["user_id"], data["disclosure_version"]])
            value = None
        elif table == "nova_ai_consents" and method == "DELETE":
            sql("delete from nova_ai_consents where user_id=%s", [owner_filter])
            value = None
        elif table == "ask_messages" and method == "GET":
            if flags.get("read_error"):
                raise requests.ConnectionError("test interrupted read")
            assert query["order"] == "created_at.desc.nullslast,id.desc"
            value = sql("""select role,content,created_at from ask_messages where user_id=%s
                           order by created_at desc nulls last,id desc limit %s""", [owner_filter, query["limit"]])
        elif method == "POST" and table in {"nova_begin_ask_clear", "nova_finish_ask_clear",
                                            "nova_clear_ask_memory", "nova_save_ask_turn"}:
            order = {
                "nova_begin_ask_clear": ["p_owner"], "nova_clear_ask_memory": ["p_owner"],
                "nova_finish_ask_clear": ["p_owner", "p_revision", "p_request"],
                "nova_save_ask_turn": ["p_owner", "p_revision", "p_request", "p_started_at", "p_question", "p_answer", "p_limit"],
            }[table]
            if table == "nova_save_ask_turn":
                posted.append(data)
                if flags.get("write_error"):
                    raise requests.Timeout("test interrupted write")
            value = sql("select " + table + "(" + ",".join(["%s"] * len(order)) + ") result",
                        [data[key] for key in order])[0]["result"]
            if flags.pop("lose_" + table, False):
                raise requests.Timeout("test discarded an already committed reply")
        else:
            raise AssertionError((method, table))
        resp = requests.Response()
        resp.status_code = 200
        resp._content = json.dumps(value, default=str).encode()
        return resp

    def auth(token):
        assert token in {"a", "b"}
        return {"id": A if token == "a" else B, "app_metadata": {"nova_ai_eligible": True}}

    def history(owner):
        return [r["content"] for r in sql("select content from ask_messages where user_id=%s order by created_at,id", [owner])]

    headers = lambda token: {"Authorization": "Bearer " + token, "X-Nova-AI-Disclosure": DISCLOSURE}
    client = api.app.test_client()
    def ask(token, question, path="/api/ask"):
        return client.post(path, json={"question": question, "archive_client_managed": True}, headers=headers(token))

    with ExitStack() as ctx:
        ctx.enter_context(patch.multiple(api, SUPABASE_URL="https://db.invalid", SUPABASE_SERVICE_ROLE_KEY="local-service"))
        ctx.enter_context(patch.object(api.ask_privacy, "table_url", "https://db.invalid/rest/v1/nova_ai_consents"))
        ctx.enter_context(patch.object(api.ask_privacy, "verify_user", side_effect=auth))
        ctx.enter_context(patch.object(requests.sessions.Session, "request", transport))
        provider = ctx.enter_context(patch.object(api, "openai_client"))
        def create(**kw):
            head = kw["messages"][0]["content"]
            if "ALLOW or BLOCK" in head:
                return SimpleNamespace(usage=None, choices=[SimpleNamespace(message=SimpleNamespace(content="ALLOW"))])
            return SimpleNamespace(usage=None, choices=[
                SimpleNamespace(message=SimpleNamespace(content="Answer to " + kw["messages"][-1]["content"]))
            ])
        provider.chat.completions.create.side_effect = create
        provider.with_options.return_value = provider
        def tutor_calls():
            return [call for call in provider.chat.completions.create.call_args_list
                    if "ALLOW or BLOCK" not in call.kwargs["messages"][0]["content"]]
        provider.moderations.create.return_value = SimpleNamespace(
            results=[SimpleNamespace(flagged=False, categories={})]
        )
        ctx.enter_context(patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": "1"}))
        ctx.enter_context(patch.object(api, "resolve_ai_entitlement", return_value={"plan_id":"free", "memory_message_limit": memory_limit}))
        ctx.enter_context(patch.object(api, "fetch_profile_ask_settings", return_value=(memory_limit,"free",api.ASK_PERSONALITY_FREE)))
        reserve = ctx.enter_context(patch.object(api, "reserve_ai_question", side_effect=lambda **kw: {"allowed":True, "request_id":str(uuid4())}))
        ctx.enter_context(patch.object(api, "finalize_ai_question", return_value={"finalized":True, "questions_used":1}))

        for token in ("a", "b"):
            assert client.put("/api/ask/consent", headers=headers(token),
                              json={"disclosure_version":DISCLOSURE, "allow":True}).json["granted"]
        flags["read_error"] = True
        assert ask("a", "unread").json["code"] == "AI_MEMORY_UNAVAILABLE"
        assert not reserve.called and not provider.chat.completions.create.called
        flags.clear()
        flags["lose_nova_save_ask_turn"] = True
        result = ask("a", "first")
        assert result.json["memory_saved"] is True, result.json
        assert reserve.call_count == len(tutor_calls()) == 1
        assert len(posted) == 2 and posted[0] == posted[1]
        assert history(A) == ["first", "Answer to first"]
        assert ask("b", "private B", "/ask").json["memory_saved"] is True
        assert "first" not in [r["content"] for r in tutor_calls()[-1].kwargs["messages"]]
        client = api.app.test_client()  # Fresh session loads context from the database.
        assert ask("a", "second").json["memory_saved"] is True
        sent = [r["content"] for r in tutor_calls()[-1].kwargs["messages"]]
        assert sent[-3:] == ["first", "Answer to first", "second"]
        flags["write_error"] = True
        failed = ask("a", "unsaved").json
        assert failed["answer"] == "Answer to unsaved" and failed["memory_saved"] is False
        assert history(A) == ["first","Answer to first","second","Answer to second"]
        flags.clear()

        intent = client.post("/api/ask/memory", headers=headers("a")).json
        stale_turn = dict(posted[-1])
        flags["lose_nova_finish_ask_clear"] = True
        assert client.delete("/api/ask/memory", headers=headers("a"), json=intent).status_code == 503
        assert history(A) == []
        assert not sql("select request_id from nova_ask_write_receipts where user_id=%s", [A])
        assert ask("a", "later").json["memory_saved"]
        assert client.delete("/api/ask/memory", headers=headers("a"), json=intent).json["cleared"]
        assert history(A) == ["later","Answer to later"]
        assert client.delete("/api/ask/memory", headers=headers("b"), json=intent).status_code == 409
        assert history(B) == ["private B","Answer to private B"]
        assert not sql("""select nova_save_ask_turn(%(p_owner)s,%(p_revision)s,%(p_request)s,%(p_started_at)s,
                   %(p_question)s,%(p_answer)s,%(p_limit)s) as saved""",stale_turn)[0]["saved"]
        assert client.delete("/api/ask/consent", headers=headers("a")).json["granted"] is False
        assert ask("a", "withdrawn").status_code == 403
        assert not sql("select request_id from nova_ask_write_receipts where user_id=%s", [A])
        assert client.delete("/api/ask/memory", headers=headers("a"), json=intent).status_code == 409
        fresh = client.post("/api/ask/memory", headers=headers("a")).json
        assert client.delete("/api/ask/memory", headers=headers("a"), json=fresh).json["cleared"]
        assert history(A) == [] and len(history(B)) == 2

        revision = sql("select memory_revision from nova_ai_consents where user_id=%s", [B])[0]["memory_revision"]
        def write(key):
            return sql("select nova_save_ask_turn(%s,%s,%s,now(),'concurrent','answer',4) saved", [B, revision, key])[0]["saved"]
        keys = [uuid4() for _ in range(6)]
        with ThreadPoolExecutor(max_workers=4) as pool:
            assert all(pool.map(write, keys + keys))
        assert len(history(B)) == 4
        assert len(sql("select request_id from nova_ask_write_receipts where user_id=%s",[B])) == 7

    print("PASS Flask + PostgreSQL: owner-scoped context after restart, lost write reply, no duplicate quota/model call, "
          "interrupted reads/writes, conditional DELETE replay, peer isolation, withdrawal, and concurrent writes/trims.")


if __name__ == "__main__":
    with fixture["postgres"]() as params:
        exercise(params)
