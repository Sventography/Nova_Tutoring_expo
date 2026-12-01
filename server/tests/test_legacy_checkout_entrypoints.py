"""Offline route-level checks for archived checkout servers."""
import ast
import hashlib
import hmac
import importlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import time
import types
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from flask import Flask, Request, jsonify, request

ROOT = Path(__file__).resolve().parents[2]
STARTS = ("/checkout/start", "/api/checkout/start", "/payments/checkout/start")


def module_from_file(path):
    spec = importlib.util.spec_from_file_location("test_nova_" + Path(path).stem, ROOT / path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def legacy_payments():
    # Use a private package so the legacy server does not initialize real
    # deployment config or collide with the canonical Flask module.
    pkg = types.ModuleType("fixture_legacy_payments")
    pkg.__path__ = [str(ROOT / "server")]
    with patch.dict(sys.modules, {pkg.__name__: pkg, "dotenv": None}):
        service = importlib.import_module(pkg.__name__ + ".payments_server")
        webhook = importlib.import_module(pkg.__name__ + ".webhooks")
    return service.app, webhook


class LegacyCheckoutTests(unittest.TestCase):
    def assert_retired(self, app, paths):
        with patch.object(Request, "get_data", side_effect=AssertionError("read checkout body")), \
             patch.object(Request, "get_json", side_effect=AssertionError("parsed checkout body")):
            for path in paths:
                with self.subTest(path=path):
                    response = app.test_client().post(path, json={"fixture": True})
                    self.assertEqual(response.status_code, 410)
                    self.assertFalse(response.json["ok"])
                    self.assertEqual(set(response.json), {"ok", "error"})

    def test_independent_servers_and_blueprints(self):
        for source, paths in [
            ("server_mini.py", STARTS),
            ("server/server_mini.py", (*STARTS, "/wallet/spend", "/orders/coin/start",
                                      "/orders/coin/confirm", "/orders/coin/cancel")),
            ("server/dev_checkout_mock.py", ("/checkout/start",)),
        ]:
            with self.subTest(source=source):
                app = module_from_file(source).app
                self.assert_retired(app, paths)
                self.assertEqual(app.test_client().get("/health").status_code, 200)
        blueprint_app = Flask(__name__)
        blueprint_app.register_blueprint(module_from_file("server/coins_orders.py").coins_bp)
        blueprint_app.register_blueprint(module_from_file("server/checkout_routes.py").bp)
        self.assert_retired(blueprint_app, (*STARTS, "/orders/coins/place"))
        self.assertEqual(blueprint_app.test_client().options("/checkout/start").status_code, 200)
        self.assertEqual(blueprint_app.test_client().get("/checkout/ping").status_code, 200)

    def test_archived_account_and_root_checkout_handlers(self):
        for source, name, paths in [
            ("server/app.py", "retired_order", ("/orders/coin/start", "/orders/coin/confirm", "/api/order-email")),
            ("server.py", "api_order", ("/api/order",)),
        ]:
            # The account app creates a database at import. Mount its exact decorated
            # definition without opening an existing database or any account records.
            with self.subTest(source=source):
                app = Flask(__name__)
                tree = ast.parse((ROOT / source).read_text())
                handler = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == name)
                exec(compile(ast.Module(body=[handler], type_ignores=[]), source, "exec"), {"app": app, "jsonify": jsonify})
                self.assert_retired(app, paths)

    def test_historical_admin_reads_and_authorization(self):
        source = ROOT / "server/app.py"
        tree = ast.parse(source.read_text())
        body = [node for node in tree.body if isinstance(node, ast.FunctionDef)
                and node.name in {"ok", "bad", "admin_orders", "admin_orders_log"}]
        with TemporaryDirectory() as directory:
            app = Flask(__name__)
            order = {"id":"synthetic-historical-order", "createdAt":1}
            Path(directory, "orders.log").write_text(json.dumps(order) + "\n")
            globals_ = {"app":app, "jsonify":jsonify, "request":request, "json":json,
                        "THIS_DIR":Path(directory), "STATE":{"orders":[order]}, "ADMIN_KEY":"fixture-admin"}
            exec(compile(ast.Module(body=body, type_ignores=[]), str(source), "exec"), globals_)
            client = app.test_client()
            for path in ("/admin/orders", "/admin/orders/log"):
                self.assertEqual(client.get(path).status_code, 401)
                self.assertEqual(client.get(path, headers={"X-Admin-Key":"fixture-admin"}).json["orders"], [order])

    def test_payment_app_and_webhook_errors(self):
        app, webhook = legacy_payments()
        client = app.test_client()
        self.assert_retired(app, ("/payments/intent", "/checkout/start"))
        self.assertEqual(client.get("/events/latest").status_code, 410)
        self.assertEqual(client.get("/__diag/health").status_code, 200)
        fake_sdk = Mock()
        with patch.object(webhook, "stripe", fake_sdk), patch.dict(os.environ, clear=True):
            with patch.object(Request, "get_data", side_effect=AssertionError("premature webhook read")):
                self.assertEqual(client.post("/stripe/webhook").status_code, 503)
                os.environ["STRIPE_WEBHOOK_SECRET"] = "fixture-secret"
                self.assertEqual(client.post("/stripe/webhook").status_code, 400)
            fake_sdk.Webhook.construct_event.side_effect = ValueError("synthetic private detail")
            bad = client.post("/stripe/webhook", data=b"fixture", headers={"Stripe-Signature": "invalid"})
            self.assertEqual((bad.status_code, bad.json), (400, {"error":"Invalid webhook."}))
            fake_sdk.Webhook.construct_event.assert_called_once_with(b"fixture", "invalid", "fixture-secret")

    def test_locally_signed_stripe_event_is_acknowledged_without_publishing_payment_details(self):
        app, webhook = legacy_payments()
        if webhook.stripe is None:
            self.skipTest("Install the server's Stripe SDK for this offline signature fixture.")
        client = app.test_client()
        secret = "whsec_synthetic_local_fixture"
        payload = json.dumps({"id":"evt_fixture", "object":"event", "type":"payment_intent.succeeded",
                              "data":{"object":{"id":"pi_synthetic_local"}}}).encode()
        timestamp = str(int(time.time()))
        signature = hmac.new(secret.encode(), timestamp.encode() + b"." + payload, hashlib.sha256).hexdigest()
        headers = {"Stripe-Signature": f"t={timestamp},v1={signature}"}
        with patch.dict(os.environ, {"STRIPE_WEBHOOK_SECRET":secret}):
            confirmed = client.post("/stripe/webhook", data=payload, headers=headers)
            self.assertEqual((confirmed.status_code, confirmed.json), (200, {"received":True}))
            invalid = client.post("/stripe/webhook", data=payload + b" ", headers=headers)
            self.assertEqual((invalid.status_code, invalid.json), (400, {"error":"Invalid webhook."}))
            feed = client.get("/events/latest")
            self.assertEqual(feed.status_code, 410)
            self.assertNotIn(b"pi_synthetic_local", feed.data)
