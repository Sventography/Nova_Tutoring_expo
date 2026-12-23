"""Verify merchandise privacy controls with synthetic accounts and providers."""

from contextlib import ExitStack
import unittest
from unittest.mock import Mock, patch

from flask import Flask, Request
from merch_checkout import _CONFIG, register_merch_checkout_routes

OWNER = "00000000-0000-4000-8000-000000000001"
ORDER = "00000000-0000-4000-8000-000000000003"


class MerchEligibilityTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        stack.enter_context(patch.dict(_CONFIG))
        self.verify = Mock(return_value={"id": OWNER, "email": "owner@example.invalid"})
        self.stripe = Mock()
        self.post = stack.enter_context(patch("merch_checkout.requests.post"))
        self.get = stack.enter_context(patch("merch_checkout.requests.get"))
        app = Flask(__name__)
        app.testing = True
        register_merch_checkout_routes(
            app, supabase_url="https://db.example.invalid", service_role_key="fixture",
            stripe_module=self.stripe, stripe_secret_key="fixture", webhook_secret="fixture",
            resend_api_key="fixture", resend_from_email="from@example.invalid",
            shop_owner_email="shop@example.invalid", checkout_enabled=True,
            public_origin="https://checkout.example.invalid",
            extract_bearer_token=lambda: "fixture", verify_access_token=self.verify,
        )
        self.client = app.test_client()
        self.route = "/api/merch/checkout/start"

    def test_anonymous_and_invalid_accounts_never_pass_checkout_details(self):
        for user in (None, {}, {"id": OWNER, "is_anonymous": True}):
            self.verify.return_value = user
            with patch.object(Request, "get_json", side_effect=AssertionError("parsed checkout details")):
                response = self.client.post(self.route, json={"fixture": True})
            self.assertIn(response.status_code, (401, 403))
        self.post.assert_not_called()
        self.get.assert_not_called()
        self.stripe.checkout.Session.create.assert_not_called()

    def test_ordinary_account_uses_fixed_callbacks_and_minimal_metadata(self):
        reserved = {"order_id": ORDER, "sku": "lantern_keychain", "currency":"usd",
                    "merchandise_subtotal_cents":3999, "reward_discount_cents":0,
                    "reward_points_reserved":0, "merchandise_cash_due_cents":3999}
        self.post.return_value = Mock(status_code=200, text="fixture", **{"json.return_value": reserved})
        catalog = {"sku":"lantern_keychain", "currency":"usd", "category":"tangibles", "active":True,
                   "unit_price_cents":3999, "requires_size":False, "metadata":{"nova_manual_ready":True},
                   "reward_eligible":True,"reward_points_per_cent":2,"max_reward_discount_bps":2500,"min_cash_cents":3000}
        order = {**reserved, "id":ORDER, "user_id":OWNER, "quantity":1, "unit_price_cents":3999,
                 "status":"reserved", "shipping_amount_cents":695,
                 "metadata":{"nova_sku":"lantern_keychain","nova_fulfillment":"manual"}}
        self.get.side_effect = [Mock(status_code=200, **{"json.return_value":[row]}) for row in
                                (catalog, order, {**order, "status":"pending_payment", "payment_reference":"fixture"})]
        self.stripe.checkout.Session.create.return_value = Mock(id="fixture", url="https://checkout.stripe.com/fixture")
        response = self.client.post(self.route, base_url="https://unrelated.example.invalid",
                                    json={"sku": "lantern_keychain", "shipping": {
                                        "name": "Fixture", "address1": "1 Example St",
                                        "city": "Example", "state": "SC", "postalCode": "00000",
                                        "phone": "optional fixture", "notes": "optional fixture",
                                    }})
        self.assertEqual(response.status_code, 200, response.json)
        payment = self.stripe.checkout.Session.create.call_args.kwargs
        for key in ("success_url", "cancel_url"):
            self.assertTrue(payment[key].startswith("https://checkout.example.invalid/checkout/merch/"))
        self.assertNotIn("nova_user_id", payment["metadata"])
        shipping = self.post.call_args_list[1].kwargs["json"]["p_shipping"]
        self.assertNotIn("notes", shipping)
        self.assertNotIn("phone", shipping)

    def test_past_order_status_remains_owner_only_and_excludes_private_fields(self):
        self.get.return_value = Mock(status_code=200, **{"json.return_value": [
            {"id": ORDER, "user_id": OWNER, "metadata": {"cancelTokenHash": "fixture"},
             "shipping": {"address1": "synthetic address"}, "status": "paid"}
        ]})
        self.verify.return_value = {"id": OWNER}
        url = "/api/merch/order/" + ORDER
        response = self.client.get(url)
        self.assertEqual(response.json["order"]["status"], "paid")
        self.assertEqual(response.headers["Cache-Control"], "no-store, private")
        self.assertNotIn("metadata", response.json["order"])
        self.assertNotIn("shipping", response.json["order"])
        self.verify.return_value = {"id": "00000000-0000-4000-8000-000000000002"}
        self.assertEqual(self.client.get(url).status_code, 404)
