"""Disposable checkout: real Stripe signature validation, synthetic SDK/RPC data.

No Stripe session, email, payment, or physical fulfillment is created externally.
"""
import hashlib
import hmac
import json
import time
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import urlsplit

import stripe
from flask import Flask

import printful_fulfillment
import merch_readiness
from merch_variants import VARIANTS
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
        self.order = {"id": ORDER, "user_id": OWNER, "status": "pending_payment", "quantity": 1,
                      "shipping_amount_cents": 695, "merchandise_cash_due_cents": 850,
                      "currency": "usd", "payment_reference": "cs_test_fixture"}
        self.manual_ready = True
        self.routes = {"enabled": True, "api_key_present": True, "webhook_secret_present": True}
        stack.enter_context(patch("printful_fulfillment.configuration_status", return_value=self.routes))
        stack.enter_context(patch("printful_fulfillment.fulfillment_enabled", return_value=False))
        self.options = list(merch_readiness.options())
        self.prices = {opt.sku: opt.cents for opt in self.options}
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
        if url == "https://db.example.invalid/rest/v1/merch_catalog":
            params = kwargs["params"]
            self.assertEqual(params["active"], "eq.true")
            self.assertEqual(params["currency"], "eq.usd")
            sku = params["sku"][3:]
            price = getattr(self, "unit_cents", self.prices[sku])
            item = next(opt for opt in self.options if opt.sku == sku)
            return self.response([{"sku": sku, "unit_price_cents": price, "currency": "usd", "active": True,
                                   "requires_size": item.category == "clothing", "category": item.category,
                                   "reward_eligible": True,"reward_points_per_cent": 2,
                                   "max_reward_discount_bps": 2500,"min_cash_cents": item.min_cash,
                                   "metadata": {"nova_manual_ready": self.manual_ready}}] if price else [])
        if url == "https://db.example.invalid/rest/v1/merch_printful_variants":
            sku = kwargs["params"]["sku"][3:]
            choices = [{"sku": sku, "option": opt.size or "", "active": True,
                        "printful_variant_id": merch_readiness.checked_blanks().get((sku,opt.size), self.options.index(opt) + 9000000),
                        "printful_files": [{"id": 100}]} for opt in self.options if opt.sku == sku]
            return self.response(getattr(self, "mappings", choices))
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
            self.assertEqual(payload["p_user_id"], OWNER)
            sku = payload["p_sku"]
            price = self.prices[sku]
            self.order.update(sku=sku, status="reserved", size=payload["p_size"], unit_price_cents=price, reward_discount_cents=0,
                              reward_points_reserved=0, merchandise_subtotal_cents=price, merchandise_cash_due_cents=price,
                              metadata=dict(payload["p_metadata"]))
            self.order.update(getattr(self, "drift_fields", {}))
            return self.response({"order_id": ORDER, "sku": sku, "merchandise_cash_due_cents": price,
                                  "currency": "usd", "title": sku, "merchandise_subtotal_cents": price,
                                  "reward_discount_cents": 0, "reward_points_reserved": 0})
        if name == "nova_cancel_merch_checkout_order":
            self.cancelled = payload["p_order_id"]
            return self.response(True)
        if name == "nova_mark_merch_order_payment_pending":
            self.order["status"] = "pending_payment"
            self.assertEqual(payload["p_payment_reference"], "cs_test_fixture")
            return self.response(True)
        if name == "nova_finalize_merch_payment":
            self.assertEqual(payload["p_paid_amount_cents"], self.order["merchandise_cash_due_cents"] + 695 + 75)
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
        return self.client.post("/api/merch/checkout/start", json={"sku": "lantern_keychain", "shipping": {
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
        if self.sdk.checkout.Session.create.called:
            amount = self.order["merchandise_cash_due_cents"]
            event["data"]["object"].update(metadata=dict(self.sdk.checkout.Session.create.call_args.kwargs["metadata"]),
                                          amount_subtotal=amount, amount_total=amount+695+75)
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
        self.assertEqual(args["line_items"][0]["price_data"]["unit_amount"], 3999)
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

    def setup_variants(self):
        self.ready = True
        self.created = None
        self.checked = []
        self.sent = {}
        self.post.side_effect = self.variant_rpc

    def variant_rpc(self, url, **kwargs):
        name = url.rsplit("/", 1)[-1]
        payload = kwargs["json"]
        if name == "nova_merch_variant_available":
            self.checked.append(payload)
            if self.ready is None:
                return Mock(status_code=404)
            return self.response(self.ready)
        if name == "nova_create_merch_checkout_order":
            self.created = payload
            sku = payload["p_sku"]
            if sku not in VARIANTS:
                return self.rpc(url, **kwargs)
            choice = VARIANTS[sku]
            # Synthetic server prices with 200 reward points applied.
            price = {"hoodie_nova": 12000, "tee_nova_glow": 8000, "sweat_bottoms": 7000,
                     "beanie_nova": 4500, "hat": 6000, "keychain_nova": 3000}[choice.base]
            metadata = dict(payload["p_metadata"])
            if choice.requires_mapping and choice.sizes:
                opt = next(o for o in self.options if o.sku == sku and o.size == payload["p_size"])
                metadata["nova_printful_variant_id"] = merch_readiness.checked_blanks().get(
                    (opt.sku, opt.size), self.options.index(opt) + 9000000)
            self.order.update(
                sku=sku, size=payload["p_size"], metadata=metadata, status="reserved",
                merchandise_cash_due_cents=price - 100, title_snapshot=choice.title,
                unit_price_cents=price, merchandise_subtotal_cents=price, reward_discount_cents=100,
                reward_points_reserved=200,
            )
            if getattr(self, "drift", False):
                metadata["nova_size"] = "XL"
            return self.response({
                "order_id": ORDER, "sku": sku, "title": choice.title, "currency": "usd",
                "merchandise_cash_due_cents": price - 100,
                "merchandise_subtotal_cents": price,
                "reward_discount_cents": 100, "reward_points_reserved": 200,
            })
        if name == "nova_cancel_merch_checkout_order":
            self.cancelled = payload["p_order_id"]
            return self.response(True)
        if name == "nova_finalize_merch_payment":
            self.assertEqual(payload["p_paid_amount_cents"], self.order["merchandise_cash_due_cents"] + 695 + 75)
            self.finalizations += 1
            self.order.update(status="paid")
            return self.response({"finalized": True, "order_status": "paid"})
        if name == "nova_claim_merch_notification":
            self.sent[payload["p_kind"]] = payload["p_payload"]["text"]
        return self.rpc(url, **kwargs)

    def start_variant(self, sku, size=None, **extra):
        return self.client.post("/api/merch/checkout/start", json={
            "sku": sku, "size": size, "requestedRewardPoints": 200,
            "shipping": {"name": "Fixture", "address1": "1 Example St", "city": "Example",
                         "state": "SC", "postalCode": "29405", "country": "US"}, **extra,
        })

    def paid_variant_event(self):
        event = self.event()
        amount = self.order["merchandise_cash_due_cents"]
        event["data"]["object"].update(
            metadata=dict(self.sdk.checkout.Session.create.call_args.kwargs["metadata"]),
            amount_subtotal=amount, amount_total=amount + 695 + 75,
        )
        return event

    def test_each_color_size_and_design_has_an_unambiguous_stripe_and_owner_receipt(self):
        self.setup_variants()
        seed = json.loads((Path(__file__).resolve().parents[2] / "supabase" / "seeds"
                           / "merch_color_variants.template.json").read_text())
        options = [(row["sku"], row["option"], row["color"]) for row in seed["variants"]]
        options += [(row["sku"], None, row["design"]) for row in seed["manual_keychains"]]
        self.assertEqual(len(options), 58)
        self.assertEqual(set(options), {
            (choice.sku, size, choice.label) for choice in VARIANTS.values() if choice.requires_mapping
            for size in choice.sizes or (None,)
        })
        options += [(choice.sku, size, choice.label) for choice in VARIANTS.values() if not choice.requires_mapping
                    for size in choice.sizes or (None,)]
        titles = set()
        for sku, size, label in options:
            with self.subTest(sku=sku, size=size):
                self.sent.clear()
                self.checked.clear()
                start = self.start_variant(sku, size)
                self.assertEqual(start.status_code, 200, start.json)
                self.assertEqual((start.json["sku"], start.json["size"]), (sku, size))
                self.assertEqual((self.created["p_sku"], self.created["p_size"]), (sku, size))
                self.assertEqual(self.checked, [{"p_sku": sku, "p_size": size}] if VARIANTS[sku].requires_mapping else [])
                stripe_args = self.sdk.checkout.Session.create.call_args.kwargs
                line = stripe_args["line_items"][0]["price_data"]
                self.assertEqual(line["unit_amount"], start.json["merchandiseSubtotalCents"] - 100)
                self.assertEqual(start.json["preTaxTotalCents"], line["unit_amount"] + 695)
                title = line["product_data"]["name"]
                titles.add(title)
                self.assertIn(label, title)
                self.assertEqual(stripe_args["payment_intent_data"]["description"], title)
                for fields in (self.created["p_metadata"], line["product_data"]["metadata"], stripe_args["metadata"],
                               stripe_args["payment_intent_data"]["metadata"]):
                    self.assertEqual(fields["nova_sku"], sku)
                    self.assertEqual(fields["nova_color" if size else "nova_design"], label)
                    self.assertEqual(fields.get("nova_size"), size)
                    self.assertNotIn("nova_user_id", fields)
                self.assertEqual(self.webhook(self.paid_variant_event()).status_code, 200)
                for recipient in ("owner_fulfillment", "customer_confirmation"):
                    lines = self.sent[recipient].splitlines()
                    self.assertIn(f"SKU: {sku}", lines)
                    self.assertIn(("Color: " if size else "Design: ") + label, lines)
                    if size:
                        self.assertIn(f"Size: {size}", lines)
        self.assertEqual(len(titles), 80)
        self.assertEqual(self.finalizations, len(titles))

    def test_catalog_preview_checks_the_exact_selection_before_address_collection(self):
        def preview(sku, size=None):
            return self.client.get("/api/merch/config", query_string={"sku": sku, "size": size}).json

        self.unit_cents = None
        self.assertFalse(preview("lantern_keychain")["variant_available"])
        self.unit_cents = 3999
        self.assertEqual(preview("lantern_keychain")["unit_price_cents"], 3999)
        self.assertFalse(preview("plushie_star")["variant_available"])
        self.assertFalse(preview("unlisted")["variant_available"])
        self.assertFalse(preview("phone_case", "unsupported")["variant_available"])
        self.unit_cents = 4000
        mapping = {"sku": "phone_case", "option": "iPhone 16", "active": True, "printful_variant_id": 20306,
                   "printful_files": [{"id": 100}]}
        for rows in ([], [mapping, mapping], [{**mapping, "active": False}], [{**mapping, "printful_files": []}],
                     [{**mapping, "printful_files": [{"url": "https://REPLACE_WITH_PUBLIC_DESIGN_FILE/case.png"}]}]):
            self.mappings = rows
            self.assertFalse(preview("phone_case", "iPhone 16")["variant_available"])
        self.mappings = [mapping]
        self.assertEqual(preview("phone_case", "iPhone 16")["unit_price_cents"], 4000)
        self.assertFalse(preview("phone_case", "iPhone 16 Pro")["variant_available"])
        for character in ("nova", "lunis"):
            for inches, cents, blank in ((10, 5500, 19122), (16, 5900, 19123), (22, 6900, 19124)):
                sku = f"pillow_{character}_{inches}"
                self.mappings = [{**mapping, "sku": sku, "option": "", "printful_variant_id": blank}]
                self.unit_cents = cents
                self.assertEqual(preview(sku)["unit_price_cents"], cents)
                self.unit_cents += 1
                self.assertFalse(preview(sku)["variant_available"])
        self.verify.assert_not_called()
        self.post.assert_not_called()
        self.sdk.checkout.Session.create.assert_not_called()

    def test_checkout_rechecks_readiness_and_fails_closed_without_reserving(self):
        self.setup_variants()
        query = {"sku": "hoodie_nova_maroon", "size": "2XL"}
        self.assertTrue(self.client.get("/api/merch/config", query_string=query).json["variant_available"])
        self.assertEqual(self.checked, [{"p_sku": "hoodie_nova_maroon", "p_size": "2XL"}])
        for self.ready in (False, None, "true"):
            for sku, size in (("hoodie_nova_maroon", "2XL"), ("keychain_logo", None)):
                result = self.start_variant(sku, size)
                self.assertEqual(result.status_code, 409)
                self.assertEqual(result.json["code"], "MERCH_VARIANT_UNAVAILABLE")
            self.assertFalse(self.client.get("/api/merch/config", query_string=query).json["variant_available"])
        self.assertIsNone(self.created)
        self.sdk.checkout.Session.create.assert_not_called()

    def test_unsupported_or_conflicting_variant_cannot_reserve_an_order(self):
        self.setup_variants()
        for sku, size in (("hoodie_nova_navy", "XS"), ("hat_navy", "L"),
                          ("hoodie_nova", "4XL"), ("hoodie_nova_navy", "5XL"),
                          ("tee_nova_glow", "5XL"), ("tee_nova_glow_sport_grey", "4XL"),
                          ("sweat_bottoms_maroon", "4XL"), ("beanie_nova_navy", None),
                          ("hat_sport_grey", "One size"), ("keychain_logo", "L"), ("keychain_alien", None)):
            self.assertEqual(self.start_variant(sku, size).json["code"], "MERCH_VARIANT_INVALID")
        for field in ("color", "design", "printful_variant_id", "metadata", "price_cents"):
            self.assertEqual(self.start_variant("keychain_logo", **{field: "forged"}).status_code, 400)
        self.assertFalse(self.checked)
        self.assertIsNone(self.created)
        self.sdk.checkout.Session.create.assert_not_called()

    def test_stale_size_or_same_price_design_substitution_blocks_checkout_or_receipt(self):
        self.setup_variants()
        self.drift = True
        self.assertEqual(self.start_variant("hoodie_nova_navy", "M").status_code, 500)
        self.assertEqual(self.cancelled, ORDER)
        self.sdk.checkout.Session.create.assert_not_called()
        self.drift = False
        self.assertEqual(self.start_variant("keychain_lunis").status_code, 200)
        event = self.paid_variant_event()
        event["data"]["object"]["metadata"].update(nova_sku="keychain_logo", nova_design="Logo")
        self.assertEqual(self.webhook(event).status_code, 500)
        self.update.assert_not_called()
        self.assertEqual(self.finalizations, 0)
        self.assertFalse(self.sent)

    def test_payment_for_prior_size_requires_an_exact_match(self):
        from merch_variants import verify_payment_selection
        for sku in ("hoodie_nova", "tee_nova_glow_sport_grey"):
            for size in ("4XL", "5XL"):
                fields = {"nova_sku": sku, "nova_size": size, "nova_color": VARIANTS[sku].label}
                snapshot = {"sku": sku, "size": size, "metadata": {**fields, "nova_printful_variant_id": 77}}
                verify_payment_selection(snapshot, fields)
                with self.assertRaises(RuntimeError):
                    verify_payment_selection(snapshot, {**fields, "nova_size": "S"})

    def test_preflight_and_direct_checkout_share_closed_paths(self):
        for sku in ("keychain_nova", "lantern_keychain"):
            self.manual_ready = False
            self.assertFalse(self.client.get("/api/merch/config", query_string={"sku":sku}).json["variant_available"])
            self.assertEqual(self.start_variant(sku).json["code"], "MERCH_VARIANT_UNAVAILABLE")
        self.manual_ready = True
        for sku in ("plushie_bunny_book", "plushie_bunny_classic", "plushie_bunny_white", "plushie_devil",
                    "plushie_nova_pajamas", "plushie_purple", "plushie_star", "PLUSHIE_ Star"):
            self.assertEqual(self.start_variant(sku).json["code"], "MERCH_NOT_PURCHASABLE")
        for key in self.routes:
            self.routes[key] = False
            self.assertEqual(self.start_variant("phone_case", "iPhone 16").json["code"], "MERCH_VARIANT_UNAVAILABLE")
            self.routes[key] = True
        self.mappings = []
        self.assertEqual(self.start_variant("tee_nova_glow", "S").json["code"], "MERCH_VARIANT_UNAVAILABLE")
        for bad in (None, 1, "4000", 4001):
            self.unit_cents = bad
            self.assertEqual(self.start_variant("phone_case", "iPhone 16").json["code"], "MERCH_VARIANT_UNAVAILABLE")
        for sku, size in (("unknown",None), ("pajamas","4XL"), ("pillow_nova","L"),
                          ("stationery_set","S"), (" PHONE_CASE ", "unsupported"), ("phone_case", ["M"])):
            self.assertEqual(self.start_variant(sku,size).status_code,400)
        self.sdk.checkout.Session.create.assert_not_called()
        self.post.assert_not_called()

    def test_all_141_exact_app_selections_and_aliases(self):
        self.setup_variants()
        self.assertEqual(len(self.options),141)
        seen = set()
        for opt in self.options:
            with self.subTest(sku=opt.sku,size=opt.size):
                expected = (opt.sku,opt.size)
                self.assertNotIn(expected,seen)
                seen.add(expected)
                preview = self.client.get("/api/merch/config",query_string={"sku":opt.sku,"size":opt.size})
                self.assertEqual(preview.json["unit_price_cents"],opt.cents)
                receipt = self.start_variant(opt.sku,opt.size)
                self.assertEqual(receipt.status_code,200,receipt.json)
                self.assertEqual(receipt.json["merchandiseSubtotalCents"],opt.cents)
                self.assertEqual((receipt.json["sku"],receipt.json["size"]),expected)
        for legacy in ("pillow_nova","pillow_lunis"):
            self.assertEqual(self.start_variant(legacy).json["sku"],legacy+"_16")
        self.assertEqual(self.start_variant(" PiLLoW_ LuNIs_22 ").json["sku"],"pillow_lunis_22")

    def test_bad_snapshot_and_unbound_sessions_never_hand_off(self):
        for fields in ({"currency": "eur"}, {"user_id": ORDER}, {"size": "M"}, {"sku": "keychain_nova"},
                       {"unit_price_cents": 1}, {"reward_discount_cents": 1}, {"reward_points_reserved": 1},
                       {"merchandise_subtotal_cents": 1}, {"shipping_amount_cents": 1}, {"metadata": {}}):
            self.drift_fields = fields
            self.assertEqual(self.start().json["code"],"INVALID_SERVER_QUOTE")
            self.assertEqual(self.cancelled, ORDER)
            self.order.update(currency="usd",user_id=OWNER,shipping_amount_cents=695)
        self.sdk.checkout.Session.create.assert_not_called()
        self.drift_fields = {"payment_reference":"cs_wrong"}
        self.assertEqual(self.start().json["code"],"ORDER_BIND_FAILED")
        self.sdk.checkout.Session.expire.assert_called_once_with("cs_test_fixture")

    def test_paid_callback_must_match_bound_session_and_product_before_shipping(self):
        self.assertEqual(self.start_variant("pillow_nova_10").status_code,200)
        for field,value in (("id","different"),("currency","eur"),("nova_sku","pillow_lunis_10"),("nova_size","M")):
            event = self.event()
            session = event["data"]["object"]
            (session["metadata"] if field.startswith("nova_") else session)[field] = value
            self.assertEqual(self.webhook(event).status_code,500)
        self.update.assert_not_called()
        self.assertEqual(self.finalizations,0)

    def test_cancel_landing_requires_token_and_confirmed_session_expiry(self):
        self.assertEqual(self.start().status_code, 200)
        target = urlsplit(self.sdk.checkout.Session.create.call_args.kwargs["cancel_url"])
        expire = self.sdk.checkout.Session.expire
        self.client.get(target.path, query_string={"order_id": ORDER, "token": "wrong"})
        expire.assert_not_called()
        expired = {"id": "cs_test_fixture", "metadata": {"nova_merch_order_id": ORDER},
                   "payment_status": "unpaid", "status": "expired"}
        for changed in ({"id": "other"}, {"metadata": {}}, {"payment_status": "paid"}, {"status": "open"}):
            expire.return_value = {**expired, **changed}
            response = self.client.get(target.path + "?" + target.query)
            self.assertNotIn(b"Rewards were released", response.data)
            self.assertFalse(hasattr(self, "cancelled"))
        expire.return_value = expired
        response = self.client.get(target.path + "?" + target.query)
        self.assertIn(b"Rewards were released", response.data)
        self.assertEqual(self.cancelled, ORDER)

    def test_cancel_api_never_releases_on_provider_timeout_or_paid_order(self):
        self.assertEqual(self.start().status_code, 200)
        expire = self.sdk.checkout.Session.expire
        expire.side_effect = RuntimeError("simulated timeout")
        for status in ("pending_payment", "paid", "fulfilled"):
            self.order["status"] = status
            reply = self.client.post("/api/merch/checkout/cancel", json={"orderId": ORDER})
            self.assertFalse(reply.json["cancelled"])
        expire.assert_called_once_with("cs_test_fixture")
        self.assertFalse(hasattr(self, "cancelled"))

    def test_changed_artwork_keeps_a_paid_order_for_manual_review(self):
        self.assertEqual(self.start_variant("pillow_nova_10").status_code,200)
        self.assertEqual(self.webhook(self.event()).status_code,200)
        client = Mock()
        result = printful_fulfillment.fulfill_paid_order(
            self.order, variants=[{"sku":"pillow_nova_10","option":"","active":True,
                                   "printful_variant_id":19122,"printful_files":[{"id":101}]}],
            client=client, confirm=False, update_order=Mock(), notify_owner=Mock())
        self.assertEqual(result, {"manual":True,"reason":"changed_variant"})
        client.create_order.assert_not_called()

    def test_frozen_color_and_size_go_to_the_matching_printful_draft(self):
        self.setup_variants()
        self.assertEqual(self.start_variant("hoodie_nova_navy", "M").status_code, 200)
        self.assertEqual(self.webhook(self.paid_variant_event()).status_code, 200)
        client = Mock()
        client.create_order.return_value = {"id": 1234, "status": "draft"}
        printful_fulfillment.fulfill_paid_order(
            self.order, variants=[
                {"sku": "hoodie_nova_navy", "option": size, "printful_variant_id": vendor_id,
                 "active": True, "printful_files": [{"id": 100}]}
                for size, vendor_id in (("S", 5594), ("M", 5595), ("L", 5596))
            ],
            client=client, confirm=False, update_order=Mock(), notify_owner=Mock(),
        )
        client.create_order.assert_called_once()
        self.assertEqual(client.create_order.call_args.kwargs, {"confirm": False})
        self.assertEqual(client.create_order.call_args.args[0]["items"][0]["variant_id"], 5595)

    def test_changed_printful_mapping_requires_manual_review(self):
        for sku, vendor_id in (("hoodie_nova_navy", 78), ("hoodie_nova_maroon", 77)):
            client = Mock()
            result = printful_fulfillment.fulfill_paid_order(
                {"sku": "hoodie_nova_navy", "size": "L", "status": "paid",
                 "metadata": {"nova_printful_variant_id": 77}},
                variants=[{"sku": sku, "option": "L", "active": True, "printful_variant_id": vendor_id}],
                client=client, confirm=False, update_order=Mock(), notify_owner=Mock(),
            )
            self.assertEqual(result, {"manual": True, "reason": "changed_variant"})
            client.create_order.assert_not_called()
        for sku in ("keychain_nova", "keychain_logo", "keychain_lunis", "keychain_nova_charm"):
            self.assertTrue(printful_fulfillment.manual_sku({"sku": sku}))


if __name__ == "__main__":
    unittest.main()
