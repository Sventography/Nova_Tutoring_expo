import contextlib
import importlib.util
import io
import os
from pathlib import Path
import unittest
from unittest.mock import patch

import flask
import requests

entry = Path(__file__).resolve().parents[1] / "server.py"
spec = importlib.util.spec_from_file_location("nova_checkout_retirement", entry)
backend = importlib.util.module_from_spec(spec)
with patch.dict(os.environ, {"PYTHON_DOTENV_DISABLED": "1"}, clear=True), contextlib.redirect_stdout(io.StringIO()):
    spec.loader.exec_module(backend)


class CheckoutRetirementTests(unittest.TestCase):
    def test_legacy_paths_close_before_reading_order_details(self):
        client = backend.app.test_client()
        with patch.object(flask.Request, "get_json", side_effect=AssertionError("read an order")), \
             patch.object(requests.Session, "request", side_effect=AssertionError("contacted provider")):
            for route in ("/checkout/start", "/api/checkout/start", "/payments/checkout/start",
                          "/api/coin-order", "/api/fulfill", "/debug/send-test-email"):
                with self.subTest(route=route):
                    res = client.post(route, json={})
                    self.assertEqual(res.status_code, 410)
                    self.assertFalse(res.get_json()["ok"])

    def test_merchandise_stays_closed_until_enabled_by_owner(self):
        client = backend.app.test_client()
        self.assertFalse(client.get("/api/merch/config").get_json()["app_checkout_enabled"])
        res = client.post("/api/merch/checkout/start", json={})
        self.assertEqual(res.status_code, 503)
        self.assertEqual(res.get_json()["code"], "MERCH_CHECKOUT_DISABLED")
