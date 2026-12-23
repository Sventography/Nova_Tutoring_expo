"""Strict username filter: attacks, allowlist, staff rule, and list rates."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))

from username_filter import (  # noqa: E402
    USERNAME_REJECTED_MESSAGE,
    UsernameRejected,
    _BLOCKED,
    _letters_only,
    candidates,
    ensure_allowed,
    inspect_username,
    is_username_allowed,
)

FIXTURE = ROOT / "server/tests/fixtures/username_filter"
ATTACKS = [
    "xXsh1tlordXx",
    "f_u_c_k",
    "B1tchQueen",
    "N!gger",
    "n1gga",
    "n.i.g.g.e.r",
    "N!gg",
    "fuuuuck",
    "phuck",
    "$@ss",
    "a55",
    "8itch",
    "f*ck",
    "fu💩ck",
    "ѕhit",
    "sh*t",
    "f2u2c2k",
    "fck",
    "f_ck",
    "ni66er",
    "n1663r",
    "n199er",
    "n!99er",
    "adm1n",
    "n0va",
    "a.d.m.i.n",
    "fuckuntz",
    "dickuntz",
    "cockuntz",
    "coonigam",
    "pornigam",
    "titaniga",
    "seekshit",
    "lasshit",
    "paedo",
    "hitler",
    "niqqa",
    "nikka",
    "niqqer",
    "nikker",
    "niqa",
    "niqaz",
    "nikaz",
    "n1qqa",
    "n1kka",
    "n1qq3r",
    "n1kk3r",
    "n!qqa",
    "xniqqa",
    "nikka1",
    "niqq",
    "nikk",
    "n1qq",
    "n1kk",
    "n!qq",
    "n!kk",
    "xniqq",
    "xnikk",
    "crapheller",
    "scraphoe",
]
ALLOW = [
    "Dickens",
    "Cassandra",
    "Hancock",
    "Shitara",
    "Sussex",
    "assistant",
    "class",
    "Grass",
    "Pushkin",
    "Titus",
    "Analise",
    "Matsuko",
    "Cockburn",
    "Scunthorpe",
    "Essex",
    "hello",
    "therapist",
    "password",
    "classic",
    "Student",
    "novak",
    "administrator",
    "supportive",
    "Eric Svenningson",
    "Test Student",
    "Atwater",
    "Stephen",
    "Raphael",
    "Sophia",
    "Philip",
    "graphic",
    "alphabet",
    "saphire",
    "Monika",
    "Veronika",
    "Danika",
    "Annika",
    "Anika",
    "Nika",
    "Nikita",
    "Nikki",
    "Jessika",
    "Dominika",
    "Angelika",
    "Nickerson",
    "Nickers",
    "Knickers",
    "Nikaniki",
    "snicker",
    "snickers",
    "snickered",
    "snickering",
    "Kuntz",
    "Nigam",
    "titan",
    "lass",
    "seeks",
]


def _blocked_without_allowlist(name: str) -> bool:
    for candidate in candidates(name):
        for _term, pattern in _BLOCKED:
            if pattern.search(candidate):
                return True
    return False


def _lines(name: str) -> list[str]:
    return [
        line.strip()
        for line in (FIXTURE / name).read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


class UsernameFilterTests(unittest.TestCase):
    def setUp(self):
        os.environ.pop("NOVA_USERNAME_STAFF_NAMES", None)

    def test_disguised_attacks_use_the_kid_safe_message(self):
        for name in ATTACKS:
            info = inspect_username(name)
            self.assertFalse(info["allowed"], name)
            self.assertEqual(info["message"], USERNAME_REJECTED_MESSAGE)
            with self.assertRaises(UsernameRejected) as caught:
                ensure_allowed(name)
            self.assertEqual(str(caught.exception), USERNAME_REJECTED_MESSAGE)

    def test_allowlisted_real_names_pass(self):
        for name in ALLOW:
            self.assertTrue(is_username_allowed(name), name)

    def test_no_proper_name_exemption(self):
        self.assertEqual(inspect_username("Dick")["term"], "dick")
        self.assertEqual(inspect_username("Molly")["term"], "molly")
        self.assertTrue(is_username_allowed(""))
        self.assertTrue(is_username_allowed("   "))

    def test_staff_names_are_exact_and_configurable(self):
        for name in ("admin", "Nova", "moderator", "official", "support"):
            self.assertEqual(inspect_username(name)["rule"], "staff", name)
        self.assertTrue(is_username_allowed("admin", staff_names_override=[]))
        self.assertFalse(is_username_allowed("coach", staff_names_override=["coach"]))
        self.assertTrue(is_username_allowed("admin", staff_names_override=["coach"]))
        with patch.dict(os.environ, {"NOVA_USERNAME_STAFF_NAMES": ""}):
            self.assertTrue(is_username_allowed("nova"))
        with patch.dict(os.environ, {"NOVA_USERNAME_STAFF_NAMES": "coach"}):
            self.assertFalse(is_username_allowed("coach"))
            self.assertTrue(is_username_allowed("admin"))

    def test_staff_affixes_and_padding_are_blocked(self):
        for name in (
            "admin1", "nova123", "n0va1", "support1", "realnova", "thenova",
            "NovaBot", "mod", "modd", "mods", "nova_x", "nova.support",
        ):
            self.assertEqual(inspect_username(name)["rule"], "staff", name)
        for name in ("Novak", "Casanova", "Villanova", "Admiral", "Modesto", "mood"):
            self.assertTrue(is_username_allowed(name), name)
        for name in (
            "Domeniga", "Zuniga", "Jernigan", "Flanigan", "Yazzie", "Mazza",
            "Piazza", "Fuqua", "Kuntz", "jazz", "jazzy", "jazzed", "seeks",
            "pizzazz", "razz", "frazzle", "dazzle", "Mazzone", "Lazzaro",
            "Nigam", "Tsunigami", "snazzy",
        ):
            self.assertTrue(is_username_allowed(name), name)
        self.assertFalse(is_username_allowed("sucking"))
        self.assertEqual(inspect_username("mod")["rule"], "staff")

    def test_nword_q_and_k_spellings_are_blocked(self):
        for name in (
            "niqqa", "nikka", "niqqer", "nikker", "niqa", "niqaz", "nikaz",
            "n1qqa", "n1kka", "n1qq3r", "n1kk3r", "n!qqa", "xniqqa", "nikka1",
        ):
            self.assertFalse(is_username_allowed(name), name)

    def test_nika_names_pass_and_slur_spellings_still_fail(self):
        for name in (
            "Monika", "Veronika", "Danika", "Annika", "Anika", "Nika", "Nikita",
            "Nikki", "Jessika", "Dominika", "Angelika", "Nickerson", "Nickers",
            "Knickers", "Nikaniki",
            "snicker", "snickers", "snickered", "snickering",
        ):
            self.assertTrue(is_username_allowed(name), name)
        for name in (
            "niqqa", "nikka", "niqqer", "nikker", "n1qqa", "n1kka", "n1qq3r",
            "n1kk3r", "n!qqa", "xniqqa", "nikka1", "monikanikka",
            "niqq", "nikk", "n1qq", "n1kk", "n!kk", "xnikk", "snickernikka",
        ):
            self.assertFalse(is_username_allowed(name), name)

    def test_ph_boundary_does_not_hide_a_blocked_word(self):
        self.assertFalse(is_username_allowed("crapheller"))
        self.assertFalse(is_username_allowed("scraphoe"))
        for name in ("Stephen", "Raphael", "Sophia", "Philip", "graphic", "alphabet", "saphire"):
            self.assertTrue(is_username_allowed(name), name)

    def test_allowlist_does_not_hide_a_second_blocked_word(self):
        self.assertFalse(inspect_username("dickensfuck")["allowed"])
        self.assertEqual(inspect_username("ScunthorpeCunt")["term"], "cunt")
        for name in (
            "fuckuntz", "dickuntz", "cockuntz", "coonigam", "pornigam",
            "titaniga", "seekshit", "lasshit",
        ):
            self.assertFalse(is_username_allowed(name), name)

    def test_allowlist_overlap_has_no_short_bypasses(self):
        words = json.loads((ROOT / "shared/username_filter_words.json").read_text(encoding="utf-8"))
        allow_forms = {_letters_only(term) for term in words["allow"]}
        allow_forms.discard("")
        blocked_forms = {_letters_only(term) for term in words["blocked"] if len(_letters_only(term)) >= 3}
        checked = 0
        bypasses = []
        for allow in allow_forms:
            for blocked in blocked_forms:
                for left, right in ((allow, blocked), (blocked, allow)):
                    for overlap in range(0, 4):
                        if overlap > len(left) or overlap > len(right):
                            continue
                        if overlap and left[-overlap:] != right[:overlap]:
                            continue
                        joined = left + right[overlap:]
                        if len(joined) > 10 or joined in allow_forms:
                            continue
                        checked += 1
                        if is_username_allowed(joined) and _blocked_without_allowlist(joined):
                            bypasses.append(joined)
        print(f"allowlist overlap brute force: {len(bypasses)} bypasses in {checked} joins")
        self.assertEqual(bypasses, [])

    def test_corpus_rejections_match_the_locked_report(self):
        expected = json.loads((FIXTURE / "expected-rejections.json").read_text(encoding="utf-8"))
        files = {
            "first-names": "first-names.txt",
            "surnames": "surnames.txt",
            "words": "common-words.txt",
        }
        for label, filename in files.items():
            names = _lines(filename)
            self.assertEqual(len(names), expected[label]["total"], label)
            rejected = []
            for name in names:
                info = inspect_username(name)
                if not info["allowed"]:
                    rejected.append(
                        {"name": name, "rule": info["rule"], "term": info["term"]}
                    )
            wanted = [
                {"name": row["name"], "rule": row["rule"], "term": row["term"]}
                for row in expected[label]["rejected"]
            ]
            self.assertEqual(rejected, wanted, label)
            print(f"{label}: {len(rejected)} / {len(names)} rejected")
            for row in expected[label]["rejected"]:
                print(f"  {row['name']}: {row['reason']}")

    def test_typescript_filter_matches_python(self):
        names = ATTACKS + ALLOW + _lines("first-names.txt") + _lines("surnames.txt") + _lines("common-words.txt")
        # Use the local TypeScript loader when installed. The standalone tsx
        # command opens an IPC socket even for a stdin-only comparison.
        runner = (["node", "--import", "tsx"] if (ROOT / "node_modules/tsx/package.json").exists()
                  else ["npx", "--yes", "tsx"])
        result = subprocess.run(
            [*runner, str(ROOT / "server/tests/dump_username_filter.ts")],
            input=json.dumps(names),
            text=True,
            capture_output=True,
            cwd=ROOT,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        mismatches = []
        rows = result.stdout.splitlines()
        self.assertEqual(len(rows), len(names))
        for expected_name, line in zip(names, rows):
            name, allowed, rule, term = json.loads(line)
            self.assertEqual(name, expected_name)
            info = inspect_username(name)
            if (info["allowed"], info["rule"], info["term"]) != (allowed, rule, term):
                mismatches.append((name, (allowed, rule, term), (info["allowed"], info["rule"], info["term"])))
        self.assertEqual(mismatches, [])

    def test_sql_word_lists_match_the_shared_json(self):
        shared = json.loads((ROOT / "shared/username_filter_words.json").read_text(encoding="utf-8"))
        sql = (ROOT / "supabase/pending-review/20261214023000_username_filter.sql").read_text(encoding="utf-8")

        def array_after(marker: str) -> list[str]:
            start = sql.index(marker)
            end = sql.index("]::text[]", start)
            return [item.replace("''", "'") for item in __import__("re").findall(r"'([^']*)'", sql[start:end])]

        self.assertEqual(array_after("blocked text[] :="), shared["blocked"])
        self.assertEqual(array_after("allow_list text[] :="), shared["allow"])
        self.assertEqual(array_after("staff text[] :="), shared["staff"])
        self.assertIn("That name isn''t allowed. Please pick a different one.", sql)

    def test_sql_function_matches_python_when_pglite_is_available(self):
        cases = [{"name": name, "allowed": is_username_allowed(name)} for name in ATTACKS + ALLOW]
        env = os.environ.copy()
        result = subprocess.run(
            ["node", str(ROOT / "server/tests/username_filter_sql.test.mjs")],
            input=json.dumps(cases),
            text=True,
            capture_output=True,
            cwd=ROOT,
            env=env,
            check=False,
        )
        if result.returncode == 0 and "SKIP pglite" in result.stdout:
            self.skipTest("pglite is not installed")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("sql ok", result.stdout)

    def test_audit_script_is_read_only_and_refuses_remote_hosts(self):
        script = ROOT / "server/scripts/audit_existing_usernames.py"
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "names.txt"
            path.write_text("Sam\nMolly\n# comment\n", encoding="utf-8")
            result = subprocess.run(
                [sys.executable, str(script), "--file", str(path)],
                text=True,
                capture_output=True,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("Molly", result.stdout)
            self.assertNotIn("\tSam\t", result.stdout)
            self.assertEqual(list(Path(tmp).iterdir()), [path])

        remote = subprocess.run(
            [sys.executable, str(script), "--supabase"],
            text=True,
            capture_output=True,
            env={**os.environ, "SUPABASE_URL": "https://example.supabase.co"},
            check=False,
        )
        self.assertNotEqual(remote.returncode, 0)
        self.assertIn("must not be run against production", remote.stderr + remote.stdout)


class PublicNameEntrypointTests(unittest.TestCase):
    def test_certificate_and_verify_routes_reject_a_public_slur(self):
        sys.path.insert(0, str(ROOT / "server"))
        try:
            from flask import Flask
            from routes.certs_pdf import bp as certs_bp
            from routes.verify import bp as verify_bp
        except ImportError as exc:
            self.skipTest(f"certificate route dependencies are not installed: {exc}")

        import routes.certs_pdf as certs

        app = Flask(__name__)
        app.register_blueprint(certs_bp)
        app.register_blueprint(verify_bp)
        client = app.test_client()
        drawn = []
        original = certs.generate_certificate_pdf

        def record(username, score, topic):
            drawn.append(username)
            return original(username=username, score=score, topic=topic)

        certs.generate_certificate_pdf = record
        try:
            denied = client.get("/api/certificate.pdf", query_string={"user": "f_u_c_k", "topic": "Math", "score": "100"})
            allowed = client.get("/api/certificate.pdf", query_string={"user": "Sam", "topic": "Math", "score": "100"})
        finally:
            certs.generate_certificate_pdf = original
        self.assertEqual(denied.status_code, 200)
        self.assertEqual(denied.mimetype, "application/pdf")
        self.assertEqual(drawn[0], "Student")
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(drawn[1], "Sam")

        page = client.get("/verify", query_string={"user": "sh1t", "topic": "Math", "score": "100"})
        self.assertEqual(page.status_code, 200)
        self.assertNotIn("sh1t", page.get_data(as_text=True).lower())
        self.assertIn("Student", page.get_data(as_text=True))

    def test_certificate_email_substitutes_student(self):
        sys.path.insert(0, str(ROOT / "server"))
        import types
        try:
            import gmail_app
        except ImportError as exc:
            self.skipTest(f"certificate email dependencies are not installed: {exc}")
        sent = {}

        def fake_send(to, username, score, topic):
            sent["username"] = username
            return "queued"

        fake = types.ModuleType("gmail_service")
        fake.send_certificate = fake_send
        previous = {
            name: sys.modules.get(name)
            for name in ("gmail_service", "server.gmail_service")
        }
        sys.modules["gmail_service"] = fake
        sys.modules["server.gmail_service"] = fake
        try:
            response = gmail_app.app.test_client().post(
                "/send_certificate",
                json={"to": "kid@example.com", "username": "fck", "score": "90", "topic": "Math"},
            )
        finally:
            for name, module in previous.items():
                if module is None:
                    sys.modules.pop(name, None)
                else:
                    sys.modules[name] = module
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertEqual(sent["username"], "Student")

    def test_legacy_account_update_rejects_a_new_username(self):
        try:
            import flask  # noqa: F401
            import jwt  # noqa: F401
            import sqlalchemy  # noqa: F401
        except ImportError:
            self.skipTest("legacy account server dependencies are not installed")
        with tempfile.TemporaryDirectory() as tmp:
            env = {
                **os.environ,
                "DATABASE_URL": f"sqlite:///{tmp}/accounts.db",
                "JWT_SECRET": "unit-test-secret",
                "UPLOAD_ROOT": tmp,
                "PYTHONPATH": f"{ROOT}{os.pathsep}{ROOT / 'server'}",
            }
            script = r"""
import backend
from werkzeug.security import generate_password_hash
db = backend.SessionLocal()
user = backend.User(email="kid@example.com", username="Sam", password_hash=generate_password_hash("pw"))
db.add(user)
db.commit()
token = backend.create_token(user.id)
client = backend.app.test_client()
headers = {"Authorization": f"Bearer {token}"}
denied = client.patch("/api/me", json={"username": "f_u_c_k"}, headers=headers)
print("STATUS", denied.status_code)
print("ERROR", denied.get_json()["error"])
kept = client.patch("/api/me", json={"username": "Casey"}, headers=headers)
print("STATUS", kept.status_code)
print("SAVED", kept.get_json()["user"]["username"])
db.expire_all()
print("STORED", db.get(backend.User, user.id).username)
"""
            result = subprocess.run(
                [sys.executable, "-c", script],
                cwd=tmp,
                env=env,
                text=True,
                capture_output=True,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            lines = [
                line.split(" ", 1)[1]
                for line in result.stdout.splitlines()
                if line.startswith(("STATUS ", "ERROR ", "SAVED ", "STORED "))
            ]
            self.assertEqual(
                lines,
                ["400", USERNAME_REJECTED_MESSAGE, "200", "Casey", "Casey"],
                result.stdout,
            )


if __name__ == "__main__":
    unittest.main()
