"""One pillow order against Stripe test-mode signatures.

The Stripe SDK verifies the webhook. Session creation, Supabase, Resend,
and Printful are synthetic. No live key is read and no notification or
fulfillment request is made.

Catalog list prices must match the live Stripe amounts exactly:
  pillow_nova_10 / pillow_lunis_10  5500
  pillow_nova_16 / pillow_lunis_16  5900
  pillow_nova_22 / pillow_lunis_22  6900
"""

from __future__ import annotations

import hashlib
import hmac
import json
import time
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import Mock, patch

import stripe
from flask import Flask

from merch_catalog import (
    MERCH_CATALOG,
    PILLOW_PRINTFUL_VARIANTS,
    MerchNotPurchasable,
    catalog_quote,
    normalize_sku,
    purchasable_skus,
)
from merch_checkout import _CONFIG, register_merch_checkout_routes
from merch_stripe_sandbox import (
    LiveStripeKeyRefused,
    pillow_sandbox_amount_cents,
    require_stripe_test_key,
)

ROOT = Path(__file__).resolve().parents[2]
OWNER = "00000000-0000-4000-8000-000000000001"
ORDER = "00000000-0000-4000-8000-000000000003"
SECRET = "whsec_disposable_fixture"
SHIPPING = {
    "name": "Fixture",
    "address1": "1 Example St",
    "city": "Example",
    "state": "SC",
    "postalCode": "29405",
    "country": "US",
}

EXPECTED_CENTS = {
    "pillow_nova_10": 5500,
    "pillow_lunis_10": 5500,
    "pillow_nova_16": 5900,
    "pillow_lunis_16": 5900,
    "pillow_nova_22": 6900,
    "pillow_lunis_22": 6900,
}

EXPECTED_PRICE_IDS = {
    "pillow_nova_10": "price_1UmIBe9kSZMTPLPIXeO654x1",
    "pillow_lunis_10": "price_1UmIBg9kSZMTPLPI25lKa9eV",
    "pillow_nova_16": "price_1UmIBi9kSZMTPLPITOpKUJyb",
    "pillow_lunis_16": "price_1UmIBk9kSZMTPLPIC34Tk02y",
    "pillow_nova_22": "price_1UmIBm9kSZMTPLPIhVDQ66mw",
    "pillow_lunis_22": "price_1UmIBo9kSZMTPLPI9ffwMhtZ",
}

PRODUCT_ID = "prod_Vntz78wTmqAphU"
FLAT_SHIPPING = 695
TAX = 75


class PillowCatalogTests(unittest.TestCase):
    def test_catalog_prices_match_stripe_amounts(self):
        self.assertEqual(
            [sku for sku in purchasable_skus() if sku.startswith("pillow_")],
            list(EXPECTED_CENTS),
        )
        for sku, cents in EXPECTED_CENTS.items():
            row = MERCH_CATALOG[sku]
            self.assertEqual(row["price_cents"], cents, sku)
            self.assertTrue(row["purchasable"], sku)
            self.assertEqual(
                row["printful_variant_id"],
                PILLOW_PRINTFUL_VARIANTS[row["size_inches"]],
                sku,
            )
        self.assertEqual(catalog_quote("pillow_nova")["sku"], "pillow_nova_16")
        self.assertEqual(catalog_quote("pillow_nova")["price_cents"], 5900)
        self.assertEqual(catalog_quote("pillow_lunis")["sku"], "pillow_lunis_16")
        self.assertEqual(catalog_quote("pillow_lunis")["price_cents"], 5900)
        self.assertEqual(catalog_quote("  Pillow_Nova_16 ")["sku"], "pillow_nova_16")
        self.assertEqual(catalog_quote("PILLOW_NOVA")["price_cents"], 5900)
        self.assertEqual(normalize_sku(" Pillow_Lunis_22 "), "pillow_lunis_22")
        for rejected in ("plushie_star", "plushie_not_real", "pillow_nova_99", "pillow_custom"):
            with self.assertRaises(MerchNotPurchasable):
                catalog_quote(rejected)
        self.assertEqual(pillow_sandbox_amount_cents(), 5900)
        for sku in (
            "plushie_nova_pajamas",
            "plushie_bunny_classic",
            "plushie_bunny_white",
            "plushie_star",
            "plushie_bunny_book",
            "plushie_devil",
            "plushie_purple",
        ):
            self.assertFalse(MERCH_CATALOG[sku]["purchasable"], sku)

    def test_stripe_price_ids_and_printful_seed(self):
        prices = json.loads((ROOT / "server" / "prices.json").read_text())
        products = (ROOT / "app" / "_lib" / "stripeProducts.ts").read_text()
        seed = json.loads(
            (ROOT / "supabase" / "seeds" / "merch_printful_variants.template.json").read_text()
        )
        self.assertNotIn("are not offered", seed["instructions"])
        self.assertNotIn("not offered", json.dumps(seed))
        seeded = {
            (row["sku"], row["option"]): row["printful_variant_id"]
            for row in seed["variants"]
            if str(row["sku"]).startswith("pillow_")
        }
        for sku, cents in EXPECTED_CENTS.items():
            self.assertEqual(prices[sku]["priceId"], EXPECTED_PRICE_IDS[sku], sku)
            self.assertEqual(prices[sku]["productId"], PRODUCT_ID, sku)
            self.assertIn(f'"{sku}": "{PRODUCT_ID}"', products)
            inches = int(sku.rsplit("_", 1)[-1])
            self.assertEqual(seeded[(sku, "")], PILLOW_PRINTFUL_VARIANTS[inches], sku)
        self.assertEqual(seeded[("pillow_nova", "")], 19123)
        self.assertEqual(seeded[("pillow_lunis", "")], 19123)
        self.assertIn(f'"pillow_character": "{PRODUCT_ID}"', products)
        self.assertIn("txcd_99999999", products)
        held = ROOT / "supabase" / "pending-review" / "20261213203000_merch_pillow_checkout_prices.sql"
        self.assertFalse(
            (ROOT / "supabase" / "migrations" / held.name).exists(),
            "pending SQL must stay out of supabase/migrations",
        )
        migration = held.read_text()
        readme = (held.parent / "README.md").read_text()
        self.assertIn("UNAPPLIED", migration)
        self.assertIn("Compare it with the live", migration)
        self.assertNotIn("MERCH_CHECKOUT_ENABLED=true", migration)
        self.assertIn("nova_merch_quote_for_user", readme)
        self.assertIn("merch_catalog", readme)
        self.assertIn("lines 72-76", readme)
        self.assertIn("lines 109 and 144", readme)
        self.assertIn("75%", readme)
        for cents in (5500, 5900, 6900):
            self.assertIn(str(cents), migration)
        self.assertIn("plushie_%", migration)
        self.assertIn("pillow_nova_16", migration)

    def test_sandbox_refuses_live_keys(self):
        for key in ("sk_live_fixture", "rk_live_fixture", "", "pk_test_fixture", "sk_test_live_nope"):
            with self.assertRaises(LiveStripeKeyRefused):
                require_stripe_test_key(key)
        self.assertTrue(require_stripe_test_key("sk_test_fixture").startswith("sk_test_"))


class PillowCheckoutSandboxTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        stack.enter_context(patch.dict(_CONFIG))
        stack.enter_context(patch.dict(
            "os.environ",
            {"PRINTFUL_FULFILLMENT_ENABLED": "", "PRINTFUL_AUTO_CONFIRM": ""},
            clear=False,
        ))
        # Mock readiness separately from the actual fulfillment flag.
        # These tests must never send a physical fulfillment request.
        self.routes = {"enabled":False,"auto_confirm":False,"api_key_present":True,"webhook_secret_present":True}
        stack.enter_context(patch("printful_fulfillment.configuration_status", return_value=self.routes))
        self.urls = []
        self.order = {
            "id": ORDER,
            "user_id": OWNER,
            "status": "pending_payment",
            "sku": "pillow_nova_16",
            "shipping_amount_cents": FLAT_SHIPPING,
            "merchandise_cash_due_cents": 5900,
            "currency": "usd",
            "payment_reference": "cs_test_pillow",
        }
        self.finalizations = 0
        self.sdk = Mock()
        self.sdk.Webhook.construct_event = stripe.Webhook.construct_event
        self.sdk.checkout.Session.create.return_value = Mock(
            id="cs_test_pillow",
            url="https://checkout.stripe.com/c/pay/cs_test_pillow",
        )
        stack.enter_context(patch("merch_checkout.requests.post", side_effect=self.rpc))
        stack.enter_context(patch("merch_checkout.requests.get", side_effect=self.read))
        stack.enter_context(patch("merch_checkout.requests.patch", side_effect=self.write))
        self.verify = Mock(return_value={"id": OWNER, "email": "fixture@example.invalid"})
        app = Flask(__name__)
        app.testing = True
        register_merch_checkout_routes(
            app,
            supabase_url="https://db.example.invalid",
            service_role_key="fixture",
            stripe_module=self.sdk,
            stripe_secret_key="sk_test_fixture",
            webhook_secret=SECRET,
            resend_api_key="fixture",
            resend_from_email="from@example.invalid",
            shop_owner_email="shop@example.invalid",
            checkout_enabled=True,
            public_origin="https://isolated.example.invalid",
            extract_bearer_token=lambda: "synthetic-token",
            verify_access_token=self.verify,
        )
        self.client = app.test_client()

    def response(self, data):
        return Mock(status_code=200, text=json.dumps(data), **{"json.return_value": data})

    def read(self, url, **kwargs):
        self.urls.append(url)
        if url.endswith("/merch_catalog"):
            sku = kwargs["params"]["sku"][3:]
            cents = EXPECTED_CENTS[sku]
            return self.response([{"sku":sku, "unit_price_cents":cents, "currency":"usd","active":True,
                                   "category":"tangibles", "reward_eligible":True, "reward_points_per_cent":2,
                                   "requires_size":False,"max_reward_discount_bps":2500,"min_cash_cents":cents*3//4}])
        if url.endswith("/merch_printful_variants"):
            sku = kwargs["params"]["sku"][3:]
            return self.response([{"sku":sku, "option":"", "active":True, "printful_files":[{"id":100}],
                                   "printful_variant_id":catalog_quote(sku)["printful_variant_id"]}])
        self.assertTrue(url.startswith("https://db.example.invalid/rest/v1/merch_orders"))
        return self.response([self.order.copy()])

    def write(self, url, **kwargs):
        self.urls.append(url)
        self.order.update(kwargs["json"])
        return self.response(None)

    def rpc(self, url, **kwargs):
        self.urls.append(url)
        self.assertNotIn("resend.com", url)
        self.assertNotIn("printful.com", url)
        name = url.rsplit("/", 1)[-1]
        payload = kwargs.get("json", {})
        if name == "nova_expire_stale_merch_orders":
            return self.response(None)
        if name == "nova_create_merch_checkout_order":
            self.created = payload
            sku = payload["p_sku"]
            quote = catalog_quote(sku)
            price = int(quote["price_cents"]) if quote else 0
            if getattr(self, "mismatch", False):
                price = 100
            self.order.update(quantity=1, status="reserved", unit_price_cents=price, reward_discount_cents=0,
                              reward_points_reserved=0, merchandise_subtotal_cents=price, metadata=payload["p_metadata"])
            self.order["sku"] = sku
            self.order["merchandise_cash_due_cents"] = price
            self.order["title_snapshot"] = quote["title"] if quote else sku
            return self.response({
                "order_id": ORDER, "sku": sku, "merchandise_subtotal_cents": price, "reward_points_reserved": 0,
                "merchandise_cash_due_cents": price,
                "reward_discount_cents": 0,
                "currency": "usd",
                "title": quote["title"] if quote else sku,
            })
        if name == "nova_cancel_merch_checkout_order":
            self.cancelled = payload.get("p_reason")
            return self.response(True)
        if name == "nova_mark_merch_order_payment_pending":
            self.order["status"] = "pending_payment"
            return self.response(True)
        if name == "nova_finalize_merch_payment":
            first = self.order["status"] != "paid"
            self.finalizations += int(first)
            self.order["status"] = "paid"
            return self.response({"finalized": first, "order_status": "paid"})
        if name == "nova_claim_merch_notification":
            return self.response({"claimed": False, "notification_status": "sent"})
        raise AssertionError("Unexpected external operation " + url)

    def start(self, sku="pillow_nova_16", **extra):
        self.routes["enabled"] = True
        body = {"sku": sku, "shipping": SHIPPING}
        body.update(extra)
        return self.client.post("/api/merch/checkout/start", json=body)

    def event(self, cents):
        total = cents + FLAT_SHIPPING + TAX
        return {
            "id": "evt_test_pillow",
            "object": "event",
            "livemode": False,
            "type": "checkout.session.completed",
            "data": {"object": {
                "id": "cs_test_pillow",
                "object": "checkout.session",
                "currency": "usd",
                "payment_status": "paid",
                "amount_subtotal": cents,
                "amount_total": total,
                "metadata": {"nova_merch_order_id": ORDER, "nova_sku": "pillow_nova_16"},
                "total_details": {
                    "amount_shipping": FLAT_SHIPPING,
                    "amount_tax": TAX,
                    "amount_discount": 0,
                },
                "automatic_tax": {"enabled": True, "status": "complete"},
                "customer_details": {"email": "fixture@example.invalid"},
                "shipping_details": {"name": "Fixture", "address": {
                    "line1": "1 Example St",
                    "city": "Example",
                    "state": "SC",
                    "postal_code": "29405",
                    "country": "US",
                }},
            }},
        }

    def webhook(self, event):
        payload = json.dumps(event).encode()
        now = int(time.time())
        signature = hmac.new(
            SECRET.encode(),
            str(now).encode() + b"." + payload,
            hashlib.sha256,
        ).hexdigest()
        return self.client.post(
            "/api/merch/stripe/webhook",
            data=payload,
            headers={"Stripe-Signature": f"t={now},v1={signature}"},
        )

    def test_pillow_order_signed_test_webhook_and_replay(self):
        config = self.client.get("/api/merch/config").json
        self.assertFalse(config["printful_fulfillment"]["enabled"])
        self.assertFalse(config["printful_fulfillment"]["auto_confirm"])
        closed = self.client.post("/api/merch/checkout/start", json={"sku":"pillow_nova_16","shipping":SHIPPING})
        self.assertEqual(closed.json["code"], "MERCH_VARIANT_UNAVAILABLE")
        self.sdk.checkout.Session.create.assert_not_called()
        start = self.start()
        self.assertEqual(start.status_code, 200, start.json)
        self.assertEqual(self.created["p_sku"], "pillow_nova_16")
        unit = self.sdk.checkout.Session.create.call_args.kwargs["line_items"][0]["price_data"]["unit_amount"]
        self.assertEqual(unit, 5900)
        paid = self.webhook(self.event(5900))
        self.assertEqual(paid.status_code, 200, paid.json)
        self.assertEqual(self.order["status"], "paid")
        self.assertEqual(self.webhook(self.event(5900)).status_code, 200)
        self.assertEqual(self.finalizations, 1)
        self.assertTrue(all("resend.com" not in url and "printful.com" not in url for url in self.urls))
        live = self.event(5900)
        live["livemode"] = True
        self.assertEqual(self.webhook(live).status_code, 400)

    def test_each_size_uses_the_catalog_amount(self):
        for sku, cents in EXPECTED_CENTS.items():
            self.sdk.checkout.Session.create.reset_mock()
            started = self.start(sku)
            self.assertEqual(started.status_code, 200, started.json)
            unit = self.sdk.checkout.Session.create.call_args.kwargs["line_items"][0]["price_data"]["unit_amount"]
            self.assertEqual(unit, cents, sku)
            self.assertEqual(self.created["p_sku"], sku)

    def test_sixteen_inch_aliases_keep_the_catalog_price(self):
        for alias, canonical in (("pillow_nova", "pillow_nova_16"), ("pillow_lunis", "pillow_lunis_16"), ("  Pillow_Nova_16 ", "pillow_nova_16")):
            self.sdk.checkout.Session.create.reset_mock()
            started = self.start(alias)
            self.assertEqual(started.status_code, 200, started.json)
            self.assertEqual(self.created["p_sku"], canonical)
            unit = self.sdk.checkout.Session.create.call_args.kwargs["line_items"][0]["price_data"]["unit_amount"]
            self.assertEqual(unit, EXPECTED_CENTS[canonical])

    def test_client_price_and_catalog_mismatch_are_rejected(self):
        priced = self.start("pillow_nova_16", amount=100)
        self.assertEqual(priced.status_code, 400)
        self.assertEqual(priced.json["code"], "CLIENT_PRICE_REJECTED")
        self.sdk.checkout.Session.create.assert_not_called()
        plush = self.start("plushie_star")
        self.assertEqual(plush.status_code, 400)
        self.assertEqual(plush.json["code"], "MERCH_NOT_PURCHASABLE")
        unknown = self.start("pillow_nova_99")
        self.assertEqual(unknown.status_code, 400)
        self.assertEqual(unknown.json["code"], "MERCH_NOT_PURCHASABLE")
        self.mismatch = True
        mismatched = self.start("pillow_nova_10")
        self.assertEqual(mismatched.status_code, 400)
        self.assertEqual(mismatched.json["code"], "CATALOG_PRICE_MISMATCH")
        self.assertEqual(self.cancelled, "catalog_price_mismatch")
        self.sdk.checkout.Session.create.assert_not_called()


if __name__ == "__main__":
    unittest.main()
