"""Night Studio consumer billing routes with a disposable in-memory store."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
import unittest
from unittest.mock import Mock
from uuid import uuid4

import stripe
from flask import Flask

from night_studio_billing import NightStudioStore, hash_device_key, register_night_studio_routes
from night_studio_plans import catalog_payload, PLANS


OWNER = "00000000-0000-4000-8000-000000000001"
PEER = "00000000-0000-4000-8000-000000000002"
SECRET = "whsec_night_studio_fixture"
DEVICE_KEY = "device-key-night-studio-01"


class MemoryStore(NightStudioStore):
    def __init__(self):
        super().__init__("https://db.example.invalid", "fixture")
        self.entitlements = []
        self.demo = []
        self.events = []

    def get_rows(self, table, params):
        rows = {
            "night_studio_entitlements": self.entitlements,
            "night_studio_demo_usage": self.demo,
            "night_studio_stripe_webhook_events": self.events,
        }[table]
        matched = []
        for row in rows:
            ok = True
            for key, value in params.items():
                if key == "select":
                    continue
                expected = value[3:] if str(value).startswith("eq.") else value
                if str(row.get(key) or "") != str(expected):
                    ok = False
                    break
            if ok:
                matched.append(dict(row))
        return matched

    def upsert(self, table, row, on_conflict):
        keys = [part.strip() for part in on_conflict.split(",")]
        collection = self.entitlements if table == "night_studio_entitlements" else self.demo
        for index, existing in enumerate(collection):
            if all(existing.get(key) == row.get(key) for key in keys):
                collection[index] = {**existing, **row}
                return collection[index]
        stored = {"id": str(uuid4()), **row}
        collection.append(stored)
        return stored

    def insert(self, table, row):
        if table == "night_studio_stripe_webhook_events":
            if any(item["event_id"] == row["event_id"] for item in self.events):
                return 409, {"message": "duplicate"}
            self.events.append(dict(row))
            return 201, [row]
        if table == "night_studio_demo_usage":
            stored = {"id": str(uuid4()), **row}
            self.demo.append(stored)
            return 201, [stored]
        return 400, None

    def patch(self, table, params, row):
        collection = self.demo if table == "night_studio_demo_usage" else self.entitlements
        target = params.get("id", "")[3:]
        for index, existing in enumerate(collection):
            if existing.get("id") == target:
                collection[index] = {**existing, **row}
                return
        raise RuntimeError("missing row")


class NightStudioBillingTests(unittest.TestCase):
    def setUp(self):
        self.store = MemoryStore()
        self.sdk = Mock()
        self.sdk.Webhook.construct_event = stripe.Webhook.construct_event
        self.sdk.checkout.Session.create.return_value = Mock(
            id="cs_test_night",
            url="https://checkout.stripe.com/c/pay/cs_test_night",
        )
        self.sdk.billing_portal.Session.create.return_value = Mock(
            url="https://billing.stripe.com/p/session/test",
        )
        self.verify = Mock(return_value={
            "id": OWNER,
            "email": "learner@example.invalid",
            "is_anonymous": False,
        })
        self.token = "fixture-token"
        app = Flask(__name__)
        app.testing = True
        register_night_studio_routes(
            app,
            supabase_url="https://db.example.invalid",
            service_role_key="fixture",
            stripe_module=self.sdk,
            stripe_secret_key="sk_test_fixture",
            webhook_secret=SECRET,
            extract_bearer_token=lambda: self.token,
            verify_access_token=self.verify,
            public_origin="https://nova-tutoring-expo-3.vercel.app",
            demo_hash_secret="demo-secret",
            store=self.store,
        )
        self.client = app.test_client()

    def auth_headers(self):
        return {"Authorization": "Bearer fixture-token"}

    def test_plans_return_canonical_web_and_in_app_prices(self):
        response = self.client.get("/api/night-studio/plans")
        self.assertEqual(response.status_code, 200)
        payload = response.json
        self.assertEqual(payload["plans"], catalog_payload()["plans"])
        by_id = {plan["id"]: plan for plan in payload["plans"]}
        self.assertEqual(by_id["standard_monthly"]["webCents"], 1899)
        self.assertEqual(by_id["premium_monthly"]["webCents"], 2759)
        self.assertEqual(by_id["pro_monthly"]["webCents"], 4499)
        self.assertEqual(by_id["standard_annual"]["combinedAnnualSavingsCents"], 16389)
        self.assertEqual(by_id["premium_annual"]["combinedAnnualSavingsCents"], 13909)
        self.assertEqual(by_id["pro_annual"]["combinedAnnualSavingsCents"], 23989)
        self.assertTrue(by_id["premium_annual"]["preferred"])
        self.assertEqual(sum(1 for plan in PLANS if plan["preferred"]), 1)
        self.assertEqual([pack["webCents"] for pack in payload["packs"]], [799, 999, 1999])

    def test_checkout_requires_stripe_and_uses_server_prices(self):
        app = Flask(__name__)
        app.testing = True
        register_night_studio_routes(
            app,
            supabase_url="https://db.example.invalid",
            service_role_key="fixture",
            stripe_module=None,
            stripe_secret_key="",
            webhook_secret="",
            extract_bearer_token=lambda: self.token,
            verify_access_token=self.verify,
            store=self.store,
        )
        missing = app.test_client().post(
            "/api/night-studio/checkout-session",
            json={"plan_id": "premium_annual"},
            headers=self.auth_headers(),
        )
        self.assertEqual(missing.status_code, 503)
        self.assertEqual(missing.json["error"], "stripe_not_configured")

        rejected = self.client.post(
            "/api/night-studio/checkout-session",
            json={"plan_id": "premium_annual", "price": 1},
            headers=self.auth_headers(),
        )
        self.assertEqual(rejected.status_code, 400)

        created = self.client.post(
            "/api/night-studio/checkout-session",
            json={"plan_id": "premium_annual"},
            headers=self.auth_headers(),
        )
        self.assertEqual(created.status_code, 200)
        self.assertEqual(created.json["url"], "https://checkout.stripe.com/c/pay/cs_test_night")
        kwargs = self.sdk.checkout.Session.create.call_args.kwargs
        self.assertEqual(kwargs["mode"], "subscription")
        self.assertEqual(kwargs["client_reference_id"], OWNER)
        self.assertEqual(kwargs["customer_email"], "learner@example.invalid")
        self.assertIn("/night-studio/checkout/success", kwargs["success_url"])
        self.assertIn("/night-studio/checkout/cancel", kwargs["cancel_url"])
        self.assertEqual(kwargs["line_items"][0]["price_data"]["unit_amount"], 22079)

    def test_portal_and_entitlement_unify_higher_tier(self):
        self.store.entitlements.extend([
            {
                "user_id": OWNER,
                "source": "stripe",
                "tier": "standard",
                "billing_period": "monthly",
                "status": "active",
                "pro_badge": False,
                "stripe_customer_id": "cus_fixture",
            },
            {
                "user_id": OWNER,
                "source": "apple",
                "tier": "pro",
                "billing_period": "annual",
                "status": "active",
                "pro_badge": True,
            },
        ])
        entitlement = self.client.get("/api/night-studio/entitlement", headers=self.auth_headers())
        self.assertEqual(entitlement.status_code, 200)
        self.assertEqual(entitlement.json["tier"], "pro")
        self.assertEqual(entitlement.json["source"], "apple")
        self.assertEqual({item["source"] for item in entitlement.json["sources"]}, {"stripe", "apple"})
        self.assertTrue(entitlement.json["proBadge"])
        self.assertTrue(entitlement.json["subscribed"])

        portal = self.client.post("/api/night-studio/portal-session", headers=self.auth_headers())
        self.assertEqual(portal.status_code, 200)
        self.assertEqual(
            self.sdk.billing_portal.Session.create.call_args.kwargs["customer"],
            "cus_fixture",
        )

        app = Flask(__name__)
        app.testing = True
        register_night_studio_routes(
            app,
            supabase_url="https://db.example.invalid",
            service_role_key="fixture",
            stripe_module=None,
            stripe_secret_key="",
            webhook_secret="",
            extract_bearer_token=lambda: self.token,
            verify_access_token=self.verify,
            store=self.store,
        )
        missing = app.test_client().post("/api/night-studio/portal-session", headers=self.auth_headers())
        self.assertEqual(missing.status_code, 503)
        self.assertEqual(missing.json["code"], "stripe_not_configured")

    def test_demo_heartbeat_caps_and_never_lowers_merged_usage(self):
        hashed = hash_device_key(DEVICE_KEY, "demo-secret")
        guest = self.client.post(
            "/api/night-studio/demo/heartbeat",
            json={"elapsed_seconds": 40, "device_key": DEVICE_KEY},
        )
        self.assertEqual(guest.status_code, 200)
        self.assertEqual(guest.json["demoSecondsUsed"], 40)
        self.assertEqual(guest.json["remainingSeconds"], 560)
        self.assertFalse(guest.json["expired"])

        self.token = None
        self.client.post(
            "/api/night-studio/demo/heartbeat",
            json={"elapsed_seconds": 20, "device_key_hash": hashed},
        )
        self.token = "fixture-token"
        self.store.demo.append({
            "id": str(uuid4()),
            "user_id": OWNER,
            "demo_seconds_used": 10,
        })
        merged = self.client.get(
            "/api/night-studio/demo/status",
            query_string={"device_key": DEVICE_KEY},
            headers=self.auth_headers(),
        )
        self.assertEqual(merged.status_code, 200)
        self.assertEqual(merged.json["demoSecondsUsed"], 60)
        self.assertFalse(merged.json["subscribed"])

        capped = self.client.post(
            "/api/night-studio/demo/heartbeat",
            json={"elapsed_seconds": 60, "device_key": DEVICE_KEY},
            headers=self.auth_headers(),
        )
        for _ in range(12):
            capped = self.client.post(
                "/api/night-studio/demo/heartbeat",
                json={"elapsed_seconds": 60, "device_key": DEVICE_KEY},
                headers=self.auth_headers(),
            )
        self.assertEqual(capped.json["demoSecondsUsed"], 600)
        self.assertTrue(capped.json["expired"])
        later = self.client.post(
            "/api/night-studio/demo/heartbeat",
            json={"elapsed_seconds": 15, "device_key": DEVICE_KEY},
            headers=self.auth_headers(),
        )
        self.assertEqual(later.json["demoSecondsUsed"], 600)

    def signed_event(self, event):
        payload = json.dumps(event, separators=(",", ":")).encode("utf-8")
        timestamp = str(int(time.time()))
        signed = hmac.new(
            SECRET.encode("utf-8"),
            f"{timestamp}.".encode("utf-8") + payload,
            hashlib.sha256,
        ).hexdigest()
        return payload, {"Stripe-Signature": f"t={timestamp},v1={signed}"}

    def test_webhook_is_idempotent_and_updates_entitlements(self):
        event = {
            "id": "evt_night_1",
            "type": "checkout.session.completed",
            "livemode": False,
            "data": {
                "object": {
                    "client_reference_id": OWNER,
                    "customer": "cus_fixture",
                    "subscription": "sub_fixture",
                    "metadata": {
                        "nova_night_studio": "1",
                        "user_id": OWNER,
                        "plan_id": "pro_annual",
                        "kind": "subscription",
                    },
                }
            },
        }
        payload, headers = self.signed_event(event)
        first = self.client.post("/api/night-studio/stripe/webhook", data=payload, headers=headers)
        self.assertEqual(first.status_code, 200)
        second = self.client.post("/api/night-studio/stripe/webhook", data=payload, headers=headers)
        self.assertEqual(second.status_code, 200)
        self.assertTrue(second.json.get("duplicate"))
        row = self.store.entitlements[0]
        self.assertEqual(row["tier"], "pro")
        self.assertEqual(row["billing_period"], "annual")
        self.assertTrue(row["pro_badge"])

        failed = {
            "id": "evt_night_2",
            "type": "invoice.payment_failed",
            "livemode": False,
            "data": {"object": {"subscription": "sub_fixture"}},
        }
        payload, headers = self.signed_event(failed)
        response = self.client.post("/api/night-studio/stripe/webhook", data=payload, headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.store.entitlements[0]["status"], "past_due")

        deleted = {
            "id": "evt_night_3",
            "type": "customer.subscription.deleted",
            "livemode": False,
            "data": {
                "object": {
                    "id": "sub_fixture",
                    "customer": "cus_fixture",
                    "status": "canceled",
                    "metadata": {
                        "nova_night_studio": "1",
                        "user_id": OWNER,
                        "plan_id": "pro_annual",
                    },
                }
            },
        }
        payload, headers = self.signed_event(deleted)
        response = self.client.post("/api/night-studio/stripe/webhook", data=payload, headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.store.entitlements[0]["tier"], "none")

        bad = self.client.post(
            "/api/night-studio/stripe/webhook",
            data=payload + b" ",
            headers=headers,
        )
        self.assertEqual(bad.status_code, 400)

    def test_guest_device_key_and_install_id_fallback_on_status_and_heartbeat(self):
        self.token = None
        install_id = "aabbccddeeff00112233445566778899"
        started = self.client.post(
            "/api/night-studio/demo/heartbeat",
            json={"elapsed_seconds": 12, "install_id": install_id, "started": True},
        )
        self.assertEqual(started.status_code, 200)
        self.assertEqual(started.json["demoSecondsUsed"], 12)
        self.assertFalse(started.json.get("subscribed", False))

        status = self.client.get(
            "/api/night-studio/demo/status",
            query_string={"install_id": install_id},
        )
        self.assertEqual(status.status_code, 200)
        self.assertEqual(status.json["demoSecondsUsed"], 12)
        self.assertEqual(status.json["remainingSeconds"], 588)
        self.assertFalse(status.json["subscribed"])

        canonical = self.client.post(
            "/api/night-studio/demo/heartbeat",
            json={"elapsed_seconds": 8, "device_key": install_id},
        )
        self.assertEqual(canonical.status_code, 200)
        self.assertEqual(canonical.json["demoSecondsUsed"], 20)

        header_status = self.client.get(
            "/api/night-studio/demo/status",
            headers={"X-Night-Studio-Device-Key": install_id},
        )
        self.assertEqual(header_status.json["demoSecondsUsed"], 20)

        zero = self.client.post(
            "/api/night-studio/demo/heartbeat",
            json={"elapsed_seconds": 0, "install_id": install_id},
        )
        self.assertEqual(zero.status_code, 200)
        self.assertEqual(zero.json["demoSecondsUsed"], 20)

        too_big = self.client.post(
            "/api/night-studio/demo/heartbeat",
            json={"elapsed_seconds": 61, "install_id": install_id},
        )
        self.assertEqual(too_big.status_code, 400)

    def test_demo_status_reports_subscribed_unlock_from_entitlements(self):
        self.token = None
        guest = self.client.get(
            "/api/night-studio/demo/status",
            query_string={"device_key": DEVICE_KEY},
        )
        self.assertEqual(guest.status_code, 200)
        self.assertFalse(guest.json["subscribed"])

        self.token = "fixture-token"
        locked = self.client.get("/api/night-studio/demo/status", headers=self.auth_headers())
        self.assertEqual(locked.status_code, 200)
        self.assertFalse(locked.json["subscribed"])
        entitlement = self.client.get("/api/night-studio/entitlement", headers=self.auth_headers())
        self.assertEqual(entitlement.json["tier"], "none")
        self.assertFalse(entitlement.json["subscribed"])

        self.store.entitlements.append({
            "user_id": OWNER,
            "source": "stripe",
            "tier": "premium",
            "billing_period": "annual",
            "status": "active",
            "pro_badge": False,
            "stripe_customer_id": "cus_fixture",
        })
        unlocked = self.client.get("/api/night-studio/demo/status", headers=self.auth_headers())
        self.assertTrue(unlocked.json["subscribed"])
        entitlement = self.client.get("/api/night-studio/entitlement", headers=self.auth_headers())
        self.assertEqual(entitlement.json["tier"], "premium")
        self.assertTrue(entitlement.json["subscribed"])

    def test_peer_cannot_read_another_users_entitlement_through_auth_identity(self):
        self.store.entitlements.append({
            "user_id": PEER,
            "source": "stripe",
            "tier": "premium",
            "billing_period": "annual",
            "status": "active",
            "pro_badge": False,
        })
        response = self.client.get("/api/night-studio/entitlement", headers=self.auth_headers())
        self.assertEqual(response.json["tier"], "none")
