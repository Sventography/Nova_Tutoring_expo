"""Printful fulfillment with mocked HTTP. No live Printful, Stripe, or Supabase calls."""

import hashlib
import hmac
import io
import json
import os
import time
import unittest
from contextlib import ExitStack, redirect_stdout
from unittest.mock import Mock, patch

import stripe
from flask import Flask

import printful_fulfillment
from merch_checkout import _CONFIG, register_merch_checkout_routes


OWNER = "00000000-0000-4000-8000-000000000001"
ORDER = "00000000-0000-4000-8000-000000000003"
SECRET = "whsec_disposable_fixture"
WEBHOOK_SECRET = "fixture-webhook-secret"
PRINTFUL_KEY = "fixture-printful-key"
TOKEN_MARKER = "super-secret-token"


class Response:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload
        self.headers = {}
        self.text = json.dumps(payload) if payload is not None else ""

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class PrintfulFulfillmentTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        stack.enter_context(patch.dict(_CONFIG))
        stack.enter_context(patch.dict(os.environ, {
            "PRINTFUL_FULFILLMENT_ENABLED": "true",
            "PRINTFUL_API_KEY": PRINTFUL_KEY,
            "PRINTFUL_WEBHOOK_SECRET": WEBHOOK_SECRET,
            "PRINTFUL_AUTO_CONFIRM": "",
            "PRINTFUL_STORE_ID": "",
        }))
        stack.enter_context(patch("printful_fulfillment._sleep"))
        self.order = {
            "id": ORDER,
            "user_id": OWNER,
            "status": "pending_payment",
            "sku": "hoodie_nova",
            "title_snapshot": "Nova Hoodie",
            "category_snapshot": "clothing",
            "size": "M",
            "shipping_amount_cents": 695,
            "merchandise_cash_due_cents": 850,
            "currency": "usd",
            "payment_reference": "cs_test_fixture",
            "shipping": {
                "name": "Fixture",
                "email": "customer@example.invalid",
                "address1": "1 Example St",
                "city": "Example",
                "state": "SC",
                "postalCode": "29405",
                "country": "US",
            },
        }
        self.variants = [{
            "sku": "hoodie_nova",
            "option": "M",
            "printful_variant_id": 4011,
            "printful_files": [{
                "type": "default",
                "url": "https://cdn.example.invalid/hoodie.png",
            }],
            "active": True,
        }]
        self.allow_variants = True
        self.allow_orders = True
        self.mode = "create"
        self.resend_status = 200
        self.finalizations = 0
        self.emails = []
        self.claim_kinds = []
        self.sent_keys = set()
        self.open_key = None
        self.created = []
        self.confirms = []
        self.printful_posts = 0
        self.printful_gets = 0
        self.printful_urls = []
        self.fulfillment_read = "ok"
        self.last_patch_params = {}
        self.sdk = Mock()
        self.sdk.Webhook.construct_event = stripe.Webhook.construct_event
        self.sdk.checkout.Session.retrieve.return_value = self.event()["data"]["object"]
        stack.enter_context(patch("printful_fulfillment.requests.request", side_effect=self.printful_http))
        stack.enter_context(patch("merch_checkout.requests.post", side_effect=self.post))
        stack.enter_context(patch("merch_checkout.requests.get", side_effect=self.read))
        stack.enter_context(patch("merch_checkout.requests.patch", side_effect=self.write))
        app = Flask(__name__)
        app.testing = True
        self.register(app)
        self.client = app.test_client()

    def register(self, app, enabled=True):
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
            checkout_enabled=enabled,
            public_origin="https://isolated.example.invalid",
            extract_bearer_token=lambda: "synthetic-token",
            verify_access_token=lambda token: {"id": OWNER, "email": "customer@example.invalid"},
        )

    def response(self, payload, status_code=200):
        return Response(status_code, payload)

    def read(self, url, **kwargs):
        params = kwargs.get("params") or {}
        if "merch_printful_variants" in url:
            if not self.allow_variants:
                raise AssertionError("variant map was queried")
            return self.response(list(self.variants))
        if "/auth/v1/admin/users/" in url:
            return self.response({"email": "customer@example.invalid"})
        if "merch_orders" not in url:
            raise AssertionError(url)
        select = str(params.get("select") or "")
        if "fulfillment_status" in select and self.fulfillment_read == "error":
            raise RuntimeError("db down")
        if "fulfillment_status" in select and self.fulfillment_read == "empty":
            return self.response([])
        if not self.allow_orders:
            raise AssertionError("orders were read")
        wanted = str(params.get("id") or "")
        if wanted and wanted != "eq." + ORDER:
            return self.response([])
        printful_id = str(params.get("printful_order_id") or "")
        if printful_id and printful_id != "eq." + str(self.order.get("printful_order_id") or ""):
            return self.response([])
        return self.response([dict(self.order)])

    def write(self, url, **kwargs):
        self.assertIn("merch_orders", url)
        params = kwargs.get("params") or {}
        self.last_patch_params = params
        headers = kwargs.get("headers") or {}
        representation = "representation" in str(headers.get("Prefer") or "")
        if not self._filter_allows(params):
            return self.response([])
        self.order.update(kwargs["json"])
        if representation:
            return self.response([dict(self.order)])
        return self.response(None)

    def _filter_allows(self, params):
        clause = str(params.get("or") or "")
        if "fulfillment_status" not in clause:
            return True
        current = self.order.get("fulfillment_status")
        if current in (None, ""):
            return "fulfillment_status.is.null" in clause
        return current in ("submitting", "failed") and current in clause

    def post(self, url, **kwargs):
        if "api.resend.com" in url:
            if self.resend_status >= 400:
                return self.response({"message": "resend unavailable"}, self.resend_status)
            self.emails.append(kwargs.get("json") or {})
            return self.response({"id": "email_fixture"})
        if "/rpc/" not in url:
            raise AssertionError(url)
        name = url.rsplit("/", 1)[-1]
        payload = kwargs.get("json") or {}
        if name == "nova_finalize_merch_payment":
            first = self.order.get("status") != "paid"
            self.finalizations += int(first)
            self.order["status"] = "paid"
            return self.response({
                "finalized": first,
                "order_status": "paid",
                "reward_points_debited": 0,
                "wallet_balance": 0,
            })
        if name == "nova_claim_merch_notification":
            key = payload.get("p_idempotency_key")
            self.claim_kinds.append(payload.get("p_kind"))
            if key in self.sent_keys:
                return self.response({
                    "claimed": False,
                    "notification_status": "sent",
                    "payload": payload.get("p_payload"),
                    "idempotency_key": key,
                })
            self.open_key = key
            return self.response({
                "claimed": True,
                "notification_status": "pending",
                "payload": payload.get("p_payload"),
                "idempotency_key": key,
            })
        if name == "nova_complete_merch_notification":
            if self.open_key:
                self.sent_keys.add(self.open_key)
            return self.response(True)
        if name == "nova_fail_merch_notification":
            self.open_key = None
            return self.response(True)
        raise AssertionError(name)

    def printful_http(self, method, url, **kwargs):
        self.printful_urls.append(url)
        if self.mode == "forbid":
            raise AssertionError("Printful was called")
        if method == "POST" and url.endswith("/orders"):
            self.printful_posts += 1
            self.confirms.append((kwargs.get("params") or {}).get("confirm"))
            self.created.append(kwargs.get("json") or {})
            headers = kwargs.get("headers") or {}
            self.assertTrue(str(headers.get("Authorization") or "").startswith("Bearer "))
            self.assertNotIn("X-PF-Store-Id", headers)
            if self.mode == "duplicate":
                return self.response({
                    "code": 400,
                    "result": "Order with external_id already exists",
                    "error": {"message": "Order with external_id already exists"},
                }, 400)
            if self.mode == "down":
                return self.response({
                    "code": 500,
                    "error": {"message": "Bearer " + TOKEN_MARKER + " overloaded"},
                }, 500)
            body = kwargs.get("json") or {}
            return self.response({
                "code": 200,
                "result": {
                    "id": 4242,
                    "external_id": body.get("external_id"),
                    "status": "draft",
                },
            })
        if method == "GET" and "/orders/@" in url:
            self.printful_gets += 1
            return self.response({
                "code": 200,
                "result": {"id": 77, "status": "draft", "external_id": "recovered"},
            })
        raise AssertionError(method + " " + url)

    def event(self, **changes):
        event = {
            "id": "evt_test_fixture",
            "object": "event",
            "livemode": False,
            "type": "checkout.session.completed",
            "data": {"object": {
                "id": "cs_test_fixture",
                "object": "checkout.session",
                "currency": "usd",
                "payment_status": "paid",
                "amount_subtotal": 850,
                "amount_total": 1620,
                "metadata": {"nova_merch_order_id": ORDER},
                "total_details": {
                    "amount_shipping": 695,
                    "amount_tax": 75,
                    "amount_discount": 0,
                },
                "automatic_tax": {"enabled": True, "status": "complete"},
                "customer_details": {"email": "customer@example.invalid"},
                "shipping_details": {
                    "name": "Fixture",
                    "phone": "5555550100",
                    "address": {
                        "line1": "1 Example St",
                        "city": "Example",
                        "state": "SC",
                        "postal_code": "29405",
                        "country": "US",
                    },
                },
            }},
        }
        event.update(changes)
        return event

    def stripe_webhook(self, event):
        payload = json.dumps(event).encode()
        now = int(time.time())
        signature = hmac.new(
            SECRET.encode(),
            str(now).encode() + b"." + payload,
            hashlib.sha256,
        ).hexdigest()
        with redirect_stdout(io.StringIO()) as captured:
            response = self.client.post(
                "/api/merch/stripe/webhook",
                data=payload,
                headers={"Stripe-Signature": f"t={now},v1={signature}"},
            )
        self.stripe_log = captured.getvalue()
        return response

    def success_page(self):
        return self.client.get("/checkout/merch/success?session_id=cs_test_fixture")

    def printful_webhook(self, payload, *, secret=WEBHOOK_SECRET, query=False, bearer=False, path=False):
        headers = {}
        route = "/api/merch/printful/webhook"
        if path:
            route += "/" + secret
        if query:
            route += "?secret=" + secret
        elif bearer:
            headers["Authorization"] = "Bearer " + secret
        elif secret is not None and not path:
            headers["X-Printful-Webhook-Secret"] = secret
        with redirect_stdout(io.StringIO()) as captured:
            response = self.client.post(route, json=payload, headers=headers)
        self.printful_log = captured.getvalue()
        return response

    def shipped_payload(self, external_id=None):
        return {
            "type": "package_shipped",
            "created": 1622456737,
            "retries": 0,
            "store": 12,
            "data": {
                "shipment": {
                    "carrier": "USPS",
                    "tracking_number": "9400111899223856928499",
                    "tracking_url": "https://tools.usps.com/go/TrackConfirmAction?tLabels=9400111899223856928499",
                },
                "order": {
                    "id": 4242,
                    "external_id": external_id if external_id is not None else (
                        printful_fulfillment.external_id_for_order(ORDER)
                    ),
                    "status": "fulfilled",
                },
            },
        }

    def test_external_id_and_option_follow_the_order(self):
        external = printful_fulfillment.external_id_for_order(ORDER)
        self.assertEqual(len(external), 32)
        self.assertNotIn("-", external)
        self.assertEqual(printful_fulfillment.order_id_from_external(external), ORDER)
        self.assertEqual(
            printful_fulfillment.order_option({"size": "iPhone 16 Pro"}),
            "iPhone 16 Pro",
        )
        self.assertEqual(
            printful_fulfillment.order_option({
                "size": "M",
                "metadata": {"phoneModel": "Galaxy S24"},
            }),
            "M",
        )
        self.assertEqual(
            printful_fulfillment.order_option({
                "size": "",
                "metadata": {"phone_model": "Galaxy S24"},
            }),
            "Galaxy S24",
        )
        row, reason = printful_fulfillment.select_variant(
            [{"option": "iPhone 16 Pro", "printful_variant_id": 9, "active": True}],
            "iphone 16 pro",
        )
        self.assertEqual(reason, "")
        self.assertEqual(row["printful_variant_id"], 9)
        self.assertTrue(printful_fulfillment.manual_sku({
            "sku": "keychain_nova",
            "category_snapshot": "tangibles",
        }))
        self.assertTrue(printful_fulfillment.manual_sku({"sku": "lantern_keychain"}))
        self.assertFalse(printful_fulfillment.manual_sku({
            "sku": "hoodie_nova",
            "category_snapshot": "clothing",
        }))

    def test_paid_paths_create_one_draft_and_replays_do_not(self):
        self.assertEqual(self.success_page().status_code, 200)
        self.assertEqual(self.success_page().status_code, 200)
        webhook = self.stripe_webhook(self.event())
        self.assertEqual(webhook.status_code, 200, webhook.json)
        self.assertTrue(webhook.json["ok"])
        self.assertEqual(self.finalizations, 1)
        self.assertEqual(self.order["status"], "paid")
        self.assertEqual(self.printful_posts, 1)
        self.assertEqual(self.printful_gets, 0)
        self.assertEqual(self.confirms, ["false"])
        self.assertEqual(self.order["printful_order_id"], "4242")
        self.assertEqual(self.order["fulfillment_status"], "draft")
        body = self.created[0]
        self.assertEqual(len(body["external_id"]), 32)
        self.assertEqual(
            body["external_id"],
            printful_fulfillment.external_id_for_order(ORDER),
        )
        self.assertEqual(body["recipient"]["state_code"], "SC")
        self.assertEqual(body["recipient"]["country_code"], "US")
        self.assertEqual(body["recipient"]["name"], "Fixture")
        self.assertEqual(body["items"][0]["variant_id"], 4011)
        self.assertEqual(body["items"][0]["quantity"], 1)
        self.assertEqual(
            body["items"][0]["files"][0]["url"],
            "https://cdn.example.invalid/hoodie.png",
        )
        self.assertNotIn("owner_printful_failure", self.claim_kinds)
        self.assertNotIn("owner_manual_fulfillment", self.claim_kinds)
        self.assertNotIn(PRINTFUL_KEY, self.stripe_log)
        self.assertNotIn(WEBHOOK_SECRET, json.dumps(webhook.json))

    def test_duplicate_external_id_reuses_the_existing_printful_order(self):
        self.mode = "duplicate"
        webhook = self.stripe_webhook(self.event())
        self.assertEqual(webhook.status_code, 200, webhook.json)
        self.assertEqual(self.printful_posts, 1)
        self.assertEqual(self.printful_gets, 1)
        self.assertEqual(self.order["status"], "paid")
        self.assertEqual(self.order["printful_order_id"], "77")
        self.assertEqual(self.order["fulfillment_status"], "draft")
        self.assertNotIn("owner_printful_failure", self.claim_kinds)
        external = printful_fulfillment.external_id_for_order(ORDER)
        self.assertIn("/orders/@" + external, self.printful_urls[1])

    def test_unmapped_plushie_is_not_sent_to_printful(self):
        self.mode = "forbid"
        self.allow_variants = False
        self.order["sku"] = "plushie_bunny_white"
        self.order["category_snapshot"] = "plushies"
        self.order["title_snapshot"] = "Nova Bunny Plushie"
        self.variants = [{
            "sku": "plushie_bunny_white",
            "option": "",
            "printful_variant_id": 1,
            "printful_files": [{"type": "default", "url": "https://cdn.example.invalid/plush.png"}],
            "active": True,
        }]
        webhook = self.stripe_webhook(self.event())
        self.assertEqual(webhook.status_code, 200, webhook.json)
        self.assertEqual(self.order["status"], "paid")
        self.assertEqual(self.printful_posts, 0)
        self.assertEqual(self.order["fulfillment_status"], "manual")
        self.assertEqual(self.order["fulfillment_error"], "manual:not_print_on_demand")
        self.assertIn("owner_manual_fulfillment", self.claim_kinds)
        manual = [mail for mail in self.emails if "NOT sent" in mail.get("text", "")]
        self.assertEqual(len(manual), 1)
        self.assertEqual(manual[0]["to"], ["shop@example.invalid"])
        self.assertIn("plushie_bunny_white", manual[0]["text"])

    def test_unmapped_option_is_not_sent_to_printful(self):
        self.mode = "forbid"
        self.order["size"] = "XXL"
        webhook = self.stripe_webhook(self.event())
        self.assertEqual(webhook.status_code, 200, webhook.json)
        self.assertEqual(self.printful_posts, 0)
        self.assertEqual(self.order["fulfillment_status"], "manual")
        self.assertEqual(self.order["fulfillment_error"], "manual:unmapped_option")
        self.assertIn("owner_manual_fulfillment", self.claim_kinds)

    def test_manual_order_emails_the_owner_once(self):
        self.mode = "forbid"
        self.order["sku"] = "plushie_bunny_white"
        self.order["category_snapshot"] = "plushies"
        self.order["title_snapshot"] = "Nova Bunny Plushie"
        self.assertEqual(self.success_page().status_code, 200)
        self.assertEqual(self.success_page().status_code, 200)
        webhook = self.stripe_webhook(self.event())
        self.assertEqual(webhook.status_code, 200, webhook.json)
        self.assertEqual(self.printful_posts, 0)
        self.assertEqual(self.order["fulfillment_status"], "manual")
        self.assertEqual(self.order["fulfillment_error"], "manual:not_print_on_demand")
        manual = [mail for mail in self.emails if "NOT sent" in mail.get("text", "")]
        self.assertEqual(len(manual), 1)
        self.assertEqual(manual[0]["to"], ["shop@example.invalid"])
        self.assertEqual(self.claim_kinds.count("owner_manual_fulfillment"), 1)

    def test_printful_failure_email_is_sent_once(self):
        self.mode = "down"
        first = self.stripe_webhook(self.event())
        second = self.stripe_webhook(self.event())
        self.assertEqual(first.status_code, 200, first.json)
        self.assertEqual(second.status_code, 200, second.json)
        self.assertEqual(self.order["status"], "paid")
        self.assertEqual(self.order["fulfillment_status"], "failed")
        self.assertEqual(self.printful_posts, 6)
        failed = [
            mail for mail in self.emails
            if str(mail.get("subject") or "").startswith("Printful fulfillment failed")
        ]
        self.assertEqual(len(failed), 1)
        self.assertEqual(self.claim_kinds.count("owner_printful_failure"), 1)
        self.assertIn("hoodie_nova", failed[0]["text"])

    def test_unexpected_failure_does_not_overwrite_finished_orders(self):
        self.order["status"] = "paid"
        for protected in printful_fulfillment.TERMINAL_FULFILLMENT_STATUSES:
            self.order["fulfillment_status"] = protected
            self.order["fulfillment_error"] = "keep-me"
            self.order["sku"] = "hoodie_nova"
            self.emails.clear()
            self.claim_kinds.clear()
            with patch(
                "printful_fulfillment.fulfill_paid_order",
                side_effect=RuntimeError("boom"),
            ):
                response = self.stripe_webhook(self.event())
            self.assertEqual(response.status_code, 200, response.json)
            self.assertEqual(self.order["fulfillment_status"], protected)
            self.assertEqual(self.order["fulfillment_error"], "keep-me")
            self.assertNotIn("owner_printful_failure", self.claim_kinds)

    def test_unexpected_failure_emails_the_real_order_once(self):
        with patch(
            "printful_fulfillment.fulfill_paid_order",
            side_effect=RuntimeError("boom"),
        ):
            first = self.stripe_webhook(self.event())
            second = self.stripe_webhook(self.event())
        self.assertEqual(first.status_code, 200, first.json)
        self.assertEqual(second.status_code, 200, second.json)
        self.assertEqual(self.order["fulfillment_status"], "failed")
        self.assertEqual(self.order["fulfillment_error"], "fulfillment_unavailable")
        failed = [
            mail for mail in self.emails
            if str(mail.get("subject") or "").startswith("Printful fulfillment failed")
        ]
        self.assertEqual(len(failed), 1)
        self.assertIn("SKU: hoodie_nova", failed[0]["text"])
        self.assertIn("Nova Hoodie", failed[0]["text"])
        self.assertEqual(self.claim_kinds.count("owner_printful_failure"), 1)

    def test_printful_failure_does_not_fail_the_stripe_webhook(self):
        self.mode = "down"
        webhook = self.stripe_webhook(self.event())
        self.assertEqual(webhook.status_code, 200, webhook.json)
        self.assertTrue(webhook.json["ok"])
        self.assertEqual(self.order["status"], "paid")
        self.assertEqual(self.finalizations, 1)
        self.assertEqual(self.printful_posts, 3)
        self.assertEqual(self.order["fulfillment_status"], "failed")
        self.assertNotIn(TOKEN_MARKER, str(self.order.get("fulfillment_error")))
        self.assertNotIn(TOKEN_MARKER, webhook.get_data(as_text=True))
        self.assertNotIn(TOKEN_MARKER, self.stripe_log)
        self.assertNotIn(TOKEN_MARKER, json.dumps(self.emails))
        self.assertNotIn(PRINTFUL_KEY, webhook.get_data(as_text=True) + self.stripe_log)
        failed = [mail for mail in self.emails if mail.get("subject", "").startswith("Printful fulfillment failed")]
        self.assertEqual(len(failed), 1)
        self.assertEqual(failed[0]["to"], ["shop@example.invalid"])
        self.assertIn("[redacted]", failed[0]["text"])

    def test_printful_webhook_auth_and_tracking_email(self):
        self.order["status"] = "paid"
        self.order["printful_order_id"] = "4242"
        self.order["fulfillment_status"] = "draft"
        missing = self.printful_webhook(self.shipped_payload(), secret=None)
        self.assertEqual(missing.status_code, 401)
        self.assertEqual(self.order["fulfillment_status"], "draft")
        wrong = self.printful_webhook(self.shipped_payload(), secret="wrong-secret")
        self.assertEqual(wrong.status_code, 401)
        leaked = self.printful_webhook(self.shipped_payload(), secret="wrong-secret", query=True)
        self.assertEqual(leaked.status_code, 401, leaked.json)
        self.assertEqual(self.order["fulfillment_status"], "draft")
        self.assertNotIn("wrong-secret", leaked.get_data(as_text=True) + self.printful_log)
        self.assertIn("secret=[redacted]", self.printful_log)
        self.assertEqual(self.emails, [])
        self.assertNotIn(WEBHOOK_SECRET, wrong.get_data(as_text=True) + leaked.get_data(as_text=True) + self.printful_log)

        shipped = self.printful_webhook(self.shipped_payload(), query=True)
        self.assertEqual(shipped.status_code, 200, shipped.json)
        self.assertEqual(self.order["fulfillment_status"], "shipped")
        self.assertEqual(self.order["tracking_number"], "9400111899223856928499")
        self.assertEqual(self.order["carrier"], "USPS")
        self.assertTrue(str(self.order["tracking_url"]).startswith("https://"))
        self.assertEqual(len(self.emails), 1)
        self.assertEqual(self.emails[0]["to"], ["customer@example.invalid"])
        self.assertIn("9400111899223856928499", self.emails[0]["text"])
        self.assertIn(self.order["tracking_url"], self.emails[0]["text"])
        self.assertIn("USPS", self.emails[0]["text"])
        self.assertNotIn(WEBHOOK_SECRET, shipped.get_data(as_text=True) + self.printful_log)

        again = self.printful_webhook(self.shipped_payload())
        self.assertEqual(again.status_code, 200, again.json)
        self.assertEqual(len(self.emails), 1)
        bearer = self.printful_webhook(self.shipped_payload(), bearer=True)
        self.assertEqual(bearer.status_code, 200, bearer.json)
        self.assertEqual(len(self.emails), 1)
        self.assertNotIn(WEBHOOK_SECRET, bearer.get_data(as_text=True) + self.printful_log)

        self.resend_status = 500
        self.sent_keys.clear()
        failed = self.printful_webhook(self.shipped_payload())
        self.assertEqual(failed.status_code, 500)
        self.assertEqual(self.order["fulfillment_status"], "shipped")
        self.assertEqual(self.order["tracking_number"], "9400111899223856928499")
        self.assertNotIn("resend", failed.get_data(as_text=True).lower())

    def test_path_secret_and_signed_v2_webhook(self):
        self.order["status"] = "paid"
        self.order["printful_order_id"] = "4242"
        self.order["fulfillment_status"] = "draft"
        bad_path = self.printful_webhook(
            self.shipped_payload(),
            secret="not-the-secret",
            path=True,
        )
        self.assertEqual(bad_path.status_code, 401)
        self.assertEqual(self.order["fulfillment_status"], "draft")
        self.assertNotIn("not-the-secret", bad_path.get_data(as_text=True) + self.printful_log)
        self.assertIn("/webhook/[redacted]", self.printful_log)

        path = self.printful_webhook(self.shipped_payload(), path=True)
        self.assertEqual(path.status_code, 200, path.json)
        self.assertEqual(self.order["fulfillment_status"], "shipped")
        self.assertNotIn(WEBHOOK_SECRET, path.get_data(as_text=True) + self.printful_log)

        self.order["fulfillment_status"] = "draft"
        self.sent_keys.clear()
        body = json.dumps(self.shipped_payload()).encode()
        hex_secret = "00112233445566778899aabbccddeeff"
        signature = hmac.new(bytes.fromhex(hex_secret), body, hashlib.sha256).hexdigest()
        with patch.dict(os.environ, {"PRINTFUL_WEBHOOK_SECRET": hex_secret}):
            signed = self.client.post(
                "/api/merch/printful/webhook",
                data=body,
                headers={
                    "Content-Type": "application/json",
                    "x-pf-webhook-signature": signature,
                    "x-pf-webhook-public-key": "fixture-public-key",
                },
            )
        self.assertEqual(signed.status_code, 200, signed.get_json())
        self.assertEqual(self.order["fulfillment_status"], "shipped")
        self.assertNotIn(hex_secret, signed.get_data(as_text=True))

        self.order["fulfillment_status"] = "draft"
        with patch.dict(os.environ, {"PRINTFUL_WEBHOOK_SECRET": hex_secret}):
            with redirect_stdout(io.StringIO()) as captured:
                rejected = self.client.post(
                    "/api/merch/printful/webhook?secret=" + hex_secret,
                    data=body,
                    headers={
                        "Content-Type": "application/json",
                        "x-pf-webhook-signature": "0" * 64,
                        "x-pf-webhook-public-key": "fixture-public-key",
                    },
                )
        self.assertEqual(rejected.status_code, 401)
        self.assertEqual(self.order["fulfillment_status"], "draft")
        logged = captured.getvalue() + rejected.get_data(as_text=True)
        self.assertNotIn(hex_secret, logged)
        self.assertIn("secret=[redacted]", logged)

    def test_crash_filter_keeps_a_status_that_lands_first(self):
        self.order["status"] = "paid"
        self.order.pop("fulfillment_status", None)

        def land_shipped(*args, **kwargs):
            self.order["fulfillment_status"] = "shipped"
            self.order["tracking_number"] = "already"
            raise RuntimeError("boom")

        with patch("printful_fulfillment.fulfill_paid_order", side_effect=land_shipped):
            response = self.stripe_webhook(self.event())
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(self.order["fulfillment_status"], "shipped")
        self.assertEqual(self.order["tracking_number"], "already")
        self.assertNotEqual(self.order.get("fulfillment_error"), "fulfillment_unavailable")
        self.assertIn("fulfillment_status.is.null", str(self.last_patch_params.get("or")))
        self.assertNotIn("owner_printful_failure", self.claim_kinds)

    def test_order_read_failure_is_logged_and_a_missing_order_is_skipped(self):
        self.order["status"] = "paid"
        self.fulfillment_read = "error"
        failed = self.stripe_webhook(self.event())
        self.assertEqual(failed.status_code, 200, failed.json)
        self.assertIn("order read failed", self.stripe_log)
        self.assertIsNone(self.order.get("fulfillment_status"))
        self.assertNotIn("owner_printful_failure", self.claim_kinds)

        self.fulfillment_read = "empty"
        self.claim_kinds.clear()
        missing = self.stripe_webhook(self.event())
        self.assertEqual(missing.status_code, 200, missing.json)
        self.assertIn("order unavailable", self.stripe_log)
        self.assertNotIn("order read failed", self.stripe_log)
        self.assertIsNone(self.order.get("fulfillment_status"))
        self.assertNotIn("owner_printful_failure", self.claim_kinds)

    def test_other_printful_events_update_the_order(self):
        self.order["status"] = "paid"
        self.order["printful_order_id"] = "4242"
        external = printful_fulfillment.external_id_for_order(ORDER)
        expected = {
            "package_returned": "returned",
            "order_failed": "printful_failed",
            "order_canceled": "canceled",
            "order_refunded": "refunded",
        }
        for event, status in expected.items():
            self.order["fulfillment_status"] = "draft"
            self.emails.clear()
            self.claim_kinds.clear()
            response = self.printful_webhook({
                "type": event,
                "data": {
                    "reason": "fixture",
                    "order": {"id": 4242, "external_id": external},
                },
            })
            self.assertEqual(response.status_code, 200, response.json)
            self.assertEqual(self.order["fulfillment_status"], status)
            if event == "order_failed":
                self.assertIn("owner_printful_failure", self.claim_kinds)
                self.assertEqual(self.emails[0]["to"], ["shop@example.invalid"])
            else:
                self.assertNotIn("owner_printful_failure", self.claim_kinds)
                self.assertEqual(self.emails, [])

    def test_late_failure_does_not_overwrite_shipped_or_delivered(self):
        self.order["status"] = "paid"
        self.order["printful_order_id"] = "4242"
        external = printful_fulfillment.external_id_for_order(ORDER)
        cases = {
            "shipped": ("order_failed", "order_canceled", "order_refunded"),
            "delivered": ("order_failed", "order_canceled", "order_refunded", "package_shipped"),
            "returned": ("package_shipped", "order_refunded"),
            "manual": ("package_shipped", "order_failed", "order_canceled", "order_refunded"),
        }
        for protected, events in cases.items():
            self.order["fulfillment_status"] = protected
            self.order["tracking_number"] = "9400111899223856928499"
            self.emails.clear()
            self.claim_kinds.clear()
            for event in events:
                response = self.printful_webhook({
                    "type": event,
                    "data": {
                        "reason": "fixture",
                        "shipment": {
                            "carrier": "USPS",
                            "tracking_number": "SHOULD_NOT_REPLACE",
                            "tracking_url": "https://tools.usps.com/go/TrackConfirmAction?tLabels=SHOULD_NOT_REPLACE",
                        },
                        "order": {"id": 4242, "external_id": external},
                    },
                })
                self.assertEqual(response.status_code, 200, response.json)
                self.assertTrue(response.json["ignored"])
                self.assertEqual(self.order["fulfillment_status"], protected)
                self.assertEqual(self.order["tracking_number"], "9400111899223856928499")
                self.assertEqual(self.emails, [])
                self.assertNotIn("owner_printful_failure", self.claim_kinds)

    def test_disabled_webhook_and_config_do_not_expose_secrets(self):
        config = self.client.get("/api/merch/config").json
        encoded = json.dumps(config)
        self.assertNotIn(PRINTFUL_KEY, encoded)
        self.assertNotIn(WEBHOOK_SECRET, encoded)
        self.assertTrue(config["app_checkout_enabled"])
        self.assertTrue(all(config["configured"].values()))
        self.assertNotIn("enabled", config["configured"])
        self.assertEqual(config["printful_fulfillment"], {
            "enabled": True,
            "api_key_present": True,
            "store_id_present": False,
            "webhook_secret_present": True,
            "auto_confirm": False,
        })

        closed = Flask(__name__)
        closed.testing = True
        self.register(closed, enabled=False)
        closed_client = closed.test_client()
        self.assertFalse(closed_client.get("/api/merch/config").json["app_checkout_enabled"])
        self.assertTrue(closed_client.get("/api/merch/config").json["printful_fulfillment"]["enabled"])
        denied = closed_client.post("/api/merch/checkout/start", json={})
        self.assertEqual(denied.status_code, 503)
        self.assertEqual(denied.json["code"], "MERCH_CHECKOUT_DISABLED")

        self.allow_orders = False
        with patch.dict(os.environ, {"PRINTFUL_FULFILLMENT_ENABLED": "false"}):
            disabled = self.client.post(
                "/api/merch/printful/webhook",
                json=self.shipped_payload(),
                headers={"X-Printful-Webhook-Secret": WEBHOOK_SECRET},
            )
        self.assertEqual(disabled.status_code, 503)
        self.assertIsNone(self.order.get("fulfillment_status"))

        with patch.dict(os.environ, {"PRINTFUL_WEBHOOK_SECRET": ""}):
            unconfigured = self.client.post(
                "/api/merch/printful/webhook",
                json=self.shipped_payload(),
                headers={"X-Printful-Webhook-Secret": WEBHOOK_SECRET},
            )
        self.assertEqual(unconfigured.status_code, 503)

    def test_store_header_is_sent_only_when_configured(self):
        captured = {}

        def fake(method, url, **kwargs):
            captured["headers"] = kwargs["headers"]
            captured["params"] = kwargs["params"]
            return self.response({"code": 200, "result": {"id": 5, "status": "pending"}})

        with patch.dict(os.environ, {
            "PRINTFUL_API_KEY": PRINTFUL_KEY,
            "PRINTFUL_STORE_ID": "555",
            "PRINTFUL_AUTO_CONFIRM": "true",
        }):
            client = printful_fulfillment.client_from_env()
            with patch("printful_fulfillment.requests.request", side_effect=fake):
                result = client.create_order(
                    {"external_id": "a" * 32},
                    confirm=printful_fulfillment.auto_confirm_enabled(),
                )
        self.assertEqual(result["status"], "pending")
        self.assertEqual(captured["params"]["confirm"], "true")
        self.assertEqual(captured["headers"]["X-PF-Store-Id"], "555")
        self.assertTrue(captured["headers"]["Authorization"].startswith("Bearer "))
        self.assertNotIn(PRINTFUL_KEY, captured["params"]["confirm"])


class PrintfulDisabledByDefaultTests(unittest.TestCase):
    def test_flags_default_off_and_report_presence_only(self):
        with patch.dict(os.environ, {
            "PRINTFUL_FULFILLMENT_ENABLED": "",
            "PRINTFUL_API_KEY": "",
            "PRINTFUL_STORE_ID": "",
            "PRINTFUL_WEBHOOK_SECRET": "",
            "PRINTFUL_AUTO_CONFIRM": "",
        }):
            self.assertFalse(printful_fulfillment.fulfillment_enabled())
            self.assertFalse(printful_fulfillment.auto_confirm_enabled())
            self.assertEqual(printful_fulfillment.configuration_status(), {
                "enabled": False,
                "api_key_present": False,
                "store_id_present": False,
                "webhook_secret_present": False,
                "auto_confirm": False,
            })


if __name__ == "__main__":
    unittest.main()
