"""Disposable checkout: real Stripe signature validation, synthetic SDK/RPC data.

No Stripe session, email, payment, or physical fulfillment is created externally.
"""
import hashlib
import hmac
import json
import time
import unittest
from contextlib import ExitStack
from unittest.mock import Mock, patch

import stripe
from flask import Flask

from merch_checkout import (
    _CONFIG,
    merch_line_description,
    merch_option_line,
    register_merch_checkout_routes,
)
from phone_models import is_phone_model, phone_models

OWNER = "00000000-0000-4000-8000-000000000001"
ORDER = "00000000-0000-4000-8000-000000000003"
SECRET = "whsec_disposable_fixture"


class MerchCheckoutFlowTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        stack.enter_context(patch.dict(_CONFIG))
        self.order = {"id": ORDER, "user_id": OWNER, "status": "pending_payment",
                      "shipping_amount_cents": 695, "merchandise_cash_due_cents": 850,
                      "currency": "usd", "payment_reference": "cs_test_fixture"}
        self.finalizations = 0
        self.sdk = Mock()
        self.sdk.Webhook.construct_event = stripe.Webhook.construct_event
        self.sdk.checkout.Session.create.return_value = Mock(
            id="cs_test_fixture", url="https://checkout.stripe.com/c/pay/cs_test_fixture")
        self.post = stack.enter_context(patch("merch_checkout.requests.post", side_effect=self.rpc))
        stack.enter_context(patch("merch_checkout.requests.get", side_effect=self.read))
        self.update = stack.enter_context(patch("merch_checkout.requests.patch", side_effect=self.write))
        self.verify = Mock(return_value={"id": OWNER, "email": "fixture@example.invalid"})
        app = Flask(__name__)
        app.testing = True
        self.register(app)
        self.client = app.test_client()

    def register(self, app, enabled=True, origin="https://isolated.example.invalid"):
        register_merch_checkout_routes(
            app, supabase_url="https://db.example.invalid", service_role_key="fixture",
            stripe_module=self.sdk, stripe_secret_key="sk_test_fixture", webhook_secret=SECRET,
            resend_api_key="fixture", resend_from_email="from@example.invalid",
            shop_owner_email="shop@example.invalid", checkout_enabled=enabled, public_origin=origin,
            extract_bearer_token=lambda: "synthetic-token", verify_access_token=self.verify)

    def response(self, data):
        return Mock(status_code=200, text=json.dumps(data), **{"json.return_value": data})

    def read(self, url, **kwargs):
        self.assertTrue(url.startswith("https://db.example.invalid/rest/v1/merch_orders"))
        return self.response([self.order.copy()])

    def write(self, url, **kwargs):
        self.assertEqual(kwargs["params"], {"id": "eq." + ORDER})
        self.order.update(kwargs["json"])
        return self.response(None)

    def rpc(self, url, **kwargs):
        name = url.rsplit("/", 1)[-1]
        payload = kwargs.get("json", {})
        if name == "nova_expire_stale_merch_orders":
            return self.response(None)
        if name == "nova_create_merch_checkout_order":
            self.created = payload
            if payload.get("p_sku") == "fixture-plush":
                self.assertEqual(payload["p_user_id"], OWNER)
            return self.response({"order_id": ORDER, "merchandise_cash_due_cents": 850, "currency": "usd", "title": "Phone Case"})
        if name == "nova_mark_merch_order_payment_pending":
            self.assertEqual(payload["p_payment_reference"], "cs_test_fixture")
            return self.response(True)
        if name == "nova_finalize_merch_payment":
            self.assertEqual(payload["p_paid_amount_cents"], 1620)
            self.assertEqual(payload["p_payment_reference"], "cs_test_fixture")
            first = self.order["status"] != "paid"
            self.finalizations += int(first)
            self.order["status"] = "paid"
            return self.response({"finalized": first, "order_status": "paid"})
        if name == "nova_claim_merch_notification":
            # Pretend the isolated outbox has already sent each notification;
            # no Resend request or fulfillment job is allowed by this fixture.
            return self.response({"claimed": False, "notification_status": "sent"})
        raise AssertionError("Unexpected external operation " + url)

    def start(self):
        return self.client.post("/api/merch/checkout/start", json={"sku": "fixture-plush", "shipping": {
            "name": "Fixture", "address1": "1 Example St", "city": "Example", "state": "SC",
            "postalCode": "29405", "country": "US"}})

    def event(self, **changes):
        event = {"id": "evt_test_fixture", "object": "event", "livemode": False,
                 "type": "checkout.session.completed", "data": {"object": {
                     "id": "cs_test_fixture", "object": "checkout.session", "currency": "usd",
                     "payment_status": "paid", "amount_subtotal": 850, "amount_total": 1620,
                     "metadata": {"nova_merch_order_id": ORDER},
                     "total_details": {"amount_shipping": 695, "amount_tax": 75, "amount_discount": 0},
                     "automatic_tax": {"enabled": True, "status": "complete"},
                     "customer_details": {"email": "fixture@example.invalid"},
                     "shipping_details": {"name": "Fixture", "address": {
                         "line1": "1 Example St", "city": "Example", "state": "SC",
                         "postal_code": "29405", "country": "US"}}}}}
        event.update(changes)
        return event

    def webhook(self, event, tamper=False):
        payload = json.dumps(event).encode()
        now = int(time.time())
        signature = hmac.new(SECRET.encode(), str(now).encode() + b"." + payload, hashlib.sha256).hexdigest()
        return self.client.post("/api/merch/stripe/webhook", data=payload + (b" " if tamper else b""),
                                headers={"Stripe-Signature": f"t={now},v1={signature}"})

    def test_item_to_signed_webhook_confirmed_order_and_replay(self):
        config = self.client.get("/api/merch/config").json
        self.assertTrue(config["app_checkout_enabled"])
        self.assertTrue(all(config["configured"].values()))
        start = self.start()
        self.assertEqual(start.status_code, 200, start.json)
        self.assertEqual(start.json["orderId"], ORDER)
        args = self.sdk.checkout.Session.create.call_args.kwargs
        self.assertEqual(args["line_items"][0]["price_data"]["unit_amount"], 850)
        self.assertEqual(self.webhook(self.event()).status_code, 200)
        self.assertEqual(self.order["status"], "paid")
        self.assertEqual(self.webhook(self.event()).status_code, 200)
        self.assertEqual(self.finalizations, 1)
        status = self.client.get("/api/merch/order/" + ORDER)
        self.assertEqual(status.json["order"]["status"], "paid")

    def test_bad_signature_wrong_mode_or_total_cannot_confirm(self):
        self.assertEqual(self.webhook(self.event(), tamper=True).status_code, 400)
        self.assertEqual(self.webhook(self.event(livemode=True)).status_code, 400)
        event = self.event()
        event["data"]["object"]["amount_total"] = 1
        self.assertEqual(self.webhook(event).status_code, 500)
        self.assertEqual(self.finalizations, 0)
        self.assertEqual(self.order["status"], "pending_payment")

    def test_flag_and_callback_configuration_are_distinguishable(self):
        for enabled, origin, expected in [(False, "https://isolated.example.invalid", (False, True)),
                                          (True, "http://unsafe.example.invalid", (True, False))]:
            app = Flask(__name__)
            self.register(app, enabled, origin)
            config = app.test_client().get("/api/merch/config").json
            self.assertEqual((config["configured"]["checkout_requested"], config["configured"]["public_origin"]), expected)
            self.assertFalse(config["app_checkout_enabled"])
            self.assertEqual(app.test_client().post("/api/merch/checkout/start", json={}).json["code"], "MERCH_CHECKOUT_DISABLED")

    def test_phone_model_uses_the_size_option_on_stripe_and_in_email_copy(self):
        self.assertIn("iPhone 16 Pro", phone_models())
        self.assertTrue(is_phone_model("Samsung Galaxy S26 Ultra"))
        self.assertTrue(is_phone_model("Samsung Galaxy S22 Plus"))
        self.assertTrue(is_phone_model("iPhone 17 Air"))
        self.assertFalse(is_phone_model("iPhone 11"))
        self.assertFalse(is_phone_model("iPhone 16e"))
        self.assertFalse(is_phone_model("iPhone Duo"))
        self.assertFalse(is_phone_model("Samsung Galaxy S22+"))
        self.assertFalse(is_phone_model("Google Pixel 9"))
        shipping = {
            "name": "Fixture", "address1": "1 Example St", "city": "Example", "state": "SC",
            "postalCode": "29405", "country": "US",
        }
        missing = self.client.post("/api/merch/checkout/start", json={"sku": "phone_case", "shipping": shipping})
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(missing.json["code"], "PHONE_MODEL_REQUIRED")
        self.sdk.checkout.Session.create.assert_not_called()
        unknown = self.client.post("/api/merch/checkout/start", json={
            "sku": "phone_case", "size": "Carrier pigeon", "shipping": shipping,
        })
        self.assertEqual(unknown.status_code, 400)
        chosen = self.client.post("/api/merch/checkout/start", json={
            "sku": "phone_case", "size": "iPhone 16 Pro", "shipping": shipping,
        })
        self.assertEqual(chosen.status_code, 200, chosen.json)
        self.assertEqual(self.created["p_size"], "iPhone 16 Pro")
        self.assertEqual(self.created["p_sku"], "phone_case")
        description = self.sdk.checkout.Session.create.call_args.kwargs["line_items"][0]["price_data"]["product_data"]["description"]
        self.assertEqual(description, merch_line_description("iPhone 16 Pro"))
        self.assertIn("iPhone 16 Pro", description)
        self.assertEqual(merch_option_line("phone_case", "iPhone 16 Pro"), "Phone model: iPhone 16 Pro")
        self.assertEqual(merch_option_line("hoodie_nova", "M"), "Size: M")
        self.assertIsNone(merch_option_line("phone_case", ""))


if __name__ == "__main__":
    unittest.main()
