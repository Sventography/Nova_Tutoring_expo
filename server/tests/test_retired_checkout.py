import contextlib
import importlib.util
import io
import os
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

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


    def test_webhook_errors_keep_provider_details_private(self):
        app = flask.Flask(__name__)
        processor = Mock()
        private_detail = "fixture-private-provider-detail"
        processor.Webhook.construct_event.side_effect = ValueError(private_detail)
        # Registration also records global availability. Restore the production
        # app's configuration after exercising this separate fixture instance.
        import merch_checkout
        with patch.dict(merch_checkout._CONFIG):
            backend.register_merch_checkout_routes(
                app, supabase_url="", service_role_key="", stripe_module=processor,
                stripe_secret_key="", webhook_secret="fixture", resend_api_key="",
                resend_from_email="", shop_owner_email="", extract_bearer_token=lambda: None,
                verify_access_token=lambda token: None,
            )
            with contextlib.redirect_stdout(io.StringIO()) as captured:
                res = app.test_client().post("/api/merch/stripe/webhook", data=b"fixture")
            self.assertEqual(res.status_code, 400)
            self.assertIn("ValueError", captured.getvalue())
            self.assertNotIn(private_detail, captured.getvalue() + res.get_data(as_text=True))
