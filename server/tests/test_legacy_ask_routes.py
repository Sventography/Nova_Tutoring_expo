"""Exercise the actual registered handler definitions without starting legacy services."""
import ast
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from flask import Blueprint, Flask, jsonify

ROOT = Path(__file__).resolve().parents[2]


class LegacyAskTests(unittest.TestCase):
    def test_retired_routes_return_before_any_request_access(self):
        # The old app factories also initialize their own account databases. Mount
        # only the original decorated routes in a local Flask instance instead.
        files = {
            "app.py": {"ask": "/ask", "voice_transcribe": "/voice/transcribe"},
            "app_dev.py": {"ask": "/ask", "voice_transcribe": "/voice/transcribe"},
            "backend.py": {"ask": "/api/ask", "teaser_check": "/api/teasers/check"},
            "backend/api_runner.py": {"ask": "/ask", "stt": "/stt"},
            "server.py": {"api_ask": "/api/ask"},
            "legacy_server.py": {"api_ask": "/api/ask"},
            "server/app.py": {"ask": "/ask"},
            "server/flask_app.py": {"ask": "/ask"},
        }
        for name, routes in files.items():
            with self.subTest(name=name):
                app = Flask(__name__)
                api = Blueprint("api", __name__, url_prefix="/api")
                original = ast.parse((ROOT / name).read_text())
                defs = [node for node in ast.walk(original)
                        if isinstance(node, ast.FunctionDef) and node.name in routes]
                self.assertEqual({f.name for f in defs}, set(routes))
                namespace = {"app": app, "api": api, "jsonify": jsonify}
                exec(compile(ast.Module(body=defs, type_ignores=[]), name, "exec"), namespace)
                app.register_blueprint(api)
                for endpoint in routes.values():
                    with app.test_client() as client:
                        reply = client.post(endpoint, data=b"", content_type="application/json")
                        self.assertEqual(reply.status_code, 410)
                        self.assertTrue(reply.get_json()["error"])

    def test_standalone_brainteasers_still_work_locally(self):
        spec = importlib.util.spec_from_file_location("offline_brainteasers", ROOT / "server/brain_teasers.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        app = Flask(__name__)
        app.register_blueprint(module.bp)
        with tempfile.TemporaryDirectory() as cache, patch.object(module, "CACHE_DIR", cache), app.test_client() as client:
            catalog = client.get("/api/brainteasers?date=2026-01-01").get_json()["teasers"]
            self.assertEqual(len(catalog), 5)
            self.assertNotIn("answer", catalog[0])
            answer = next(row["answer"] for row in module._generate("2026-01-01") if row["id"] == catalog[0]["id"])
            record = {"date": "2026-01-01", "id": catalog[0]["id"], "answer": answer}
            self.assertTrue(client.post("/api/brainteasers/verify", json=record).get_json()["ok"])
            self.assertFalse(client.post("/api/brainteasers/verify", json={**record, "answer": "fixture"}).get_json()["ok"])


if __name__ == "__main__":
    unittest.main()
