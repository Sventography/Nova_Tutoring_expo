"""One-time Apple purchases stay off until the server flag is enabled."""
import os
import re
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from flask import Flask

from apple_one_time_purchases import (
    BUNDLE_ID,
    ONE_TIME_PRODUCTS,
    one_time_purchases_enabled as real_one_time_purchases_enabled,
    plan_one_time_grant,
    register_apple_one_time_purchase_routes,
    sellable_product_ids,
)
from apple_purchase_policy import PRODUCTS as SANDBOX_REVIEWED
from apple_subscriptions import APPLE_PLAN_BY_PRODUCT_ID
from merch_catalog import MERCH_CATALOG

A = "00000000-0000-4000-8000-000000000001"
B = "00000000-0000-4000-8000-000000000002"


def decoded(**changes):
    data = dict(
        environment="Production",
        bundleId=BUNDLE_ID,
        transactionId="123",
        originalTransactionId="123",
        appAccountToken=A,
        revocationDate=None,
        revocationReason=None,
        inAppOwnershipType="PURCHASED",
        productId="coins_1000",
        type="Consumable",
        quantity=1,
    )
    data.update(changes)
    return SimpleNamespace(**data)


class OneTimeGrantPlanTests(unittest.TestCase):
    def plan(self, **changes):
        fields = dict(
            account_id=A,
            requested_transaction_id="123",
            expected_product_id="coins_1000",
            verified_environment="production",
            bundle_id=BUNDLE_ID,
        )
        body = changes.pop("decoded", {})
        fields.update(changes)
        return plan_one_time_grant(decoded(**body), **fields)

    def test_catalog_is_apple_digital_only(self):
        self.assertTrue(set(ONE_TIME_PRODUCTS).isdisjoint(MERCH_CATALOG))
        self.assertTrue(set(ONE_TIME_PRODUCTS).isdisjoint(APPLE_PLAN_BY_PRODUCT_ID))
        self.assertEqual(
            SANDBOX_REVIEWED.keys() - ONE_TIME_PRODUCTS.keys(),
            set(),
        )
        consumables = [
            product_id
            for product_id, product in ONE_TIME_PRODUCTS.items()
            if product.kind == "consumable"
        ]
        self.assertEqual(consumables, ["coins_1000", "coins_5000"])
        for product_id, product in ONE_TIME_PRODUCTS.items():
            if product.kind == "consumable":
                self.assertGreater(product.coins, 0)
                self.assertEqual(product.item_ids, ())
                self.assertIsNone(product.ask_memory_tier)
            else:
                self.assertEqual(product.coins, 0)
                self.assertGreaterEqual(len(product.item_ids), 1)
        self.assertEqual(
            ONE_TIME_PRODUCTS["theme_crimson_dream"].item_ids,
            ("theme_crimson",),
        )
        self.assertEqual(
            ONE_TIME_PRODUCTS["companion_nova_bunny_1"].item_ids,
            ("companion:nova_bunny",),
        )
        self.assertEqual(
            ONE_TIME_PRODUCTS["bundle_neon"].item_ids,
            ("theme_neon", "cursor_orb"),
        )
        self.assertNotIn("bundle_neon", sellable_product_ids())
        self.assertEqual(
            ONE_TIME_PRODUCTS["ask_memory_tier4"].ask_memory_limit,
            250,
        )
        self.assertIn("ask_personality_storyteller", ONE_TIME_PRODUCTS)
        client_source = (
            Path(__file__).resolve().parents[2] / "app" / "_lib" / "appleOneTimeIap.ts"
        ).read_text()
        block = client_source.split("const ONE_TIME_PRODUCT_IDS", 1)[1].split("]);", 1)[0]
        self.assertEqual(
            re.findall(r'"([a-z0-9_]+)"', block),
            list(ONE_TIME_PRODUCTS),
        )
        server_source = (
            Path(__file__).resolve().parents[1] / "apple_one_time_purchases.py"
        ).read_text().lower()
        self.assertNotIn("stripe", server_source)

    def test_grants_match_apple_product_not_client_amounts(self):
        coins = self.plan()
        self.assertEqual((coins.coins, coins.item_ids, coins.kind), (1000, (), "consumable"))
        theme = self.plan(
            expected_product_id="theme_neon",
            decoded={"productId": "theme_neon", "type": "Non-Consumable"},
        )
        self.assertEqual((theme.coins, theme.item_ids), (0, ("theme_neon",)))
        memory = self.plan(
            expected_product_id="ask_memory_tier2",
            decoded={"productId": "ask_memory_tier2", "type": "Non-Consumable"},
        )
        self.assertEqual((memory.ask_memory_tier, memory.ask_memory_limit), ("tier2", 50))

    def test_rejections(self):
        cases = [
            ({"decoded": {"appAccountToken": B}}, "Account mismatch"),
            ({"decoded": {"appAccountToken": None}}, "Account mismatch"),
            ({"decoded": {"environment": "Sandbox"}}, "Environment mismatch"),
            ({"verified_environment": "xcode"}, "Environment mismatch"),
            ({"decoded": {"bundleId": "other.app"}}, "Wrong app"),
            ({"decoded": {"transactionId": "124"}}, "Invalid transaction"),
            ({"decoded": {"revocationDate": 1}}, "Revoked transaction"),
            ({"decoded": {"inAppOwnershipType": "FAMILY_SHARED"}}, "Unsupported ownership"),
            ({"decoded": {"productId": "nova_ai_plus_monthly", "type": "Auto-Renewable Subscription"}}, "Subscription product"),
            ({"decoded": {"productId": "unknown"}}, "Unreviewed product"),
            ({"expected_product_id": "coins_5000"}, "Product mismatch"),
            ({"expected_product_id": ""}, "Product mismatch"),
            ({"decoded": {"type": "Non-Consumable"}}, "Product type mismatch"),
            ({"decoded": {"quantity": 2}}, "Unsupported quantity"),
            ({"decoded": {"quantity": True}}, "Unsupported quantity"),
            ({"decoded": {"quantity": None}}, "Unsupported quantity"),
        ]
        for changes, message in cases:
            with self.subTest(changes=changes):
                with self.assertRaisesRegex(ValueError, message):
                    self.plan(**changes)


class OneTimePurchaseRouteTests(unittest.TestCase):
    def setUp(self):
        self.lookup = patch("apple_one_time_purchases._lookup_transaction")
        self.lookup_mock = self.lookup.start()
        self.addCleanup(self.lookup.stop)
        self.lookup_mock.return_value = ("production", decoded())
        self.rpc = patch("apple_one_time_purchases.requests.post")
        self.rpc_mock = self.rpc.start()
        self.addCleanup(self.rpc.stop)
        self.rpc_mock.return_value.status_code = 200
        self.rpc_mock.return_value.text = '{"status":"granted"}'
        self.rpc_mock.return_value.json.return_value = {
            "status": "granted",
            "balance": 1000,
            "coins": 1000,
            "item_ids": [],
            "product_id": "coins_1000",
        }
        self.enabled = patch(
            "apple_one_time_purchases.one_time_purchases_enabled",
            return_value=False,
        )
        self.enabled_mock = self.enabled.start()
        self.addCleanup(self.enabled.stop)
        self.verify = Mock(return_value={"id": A, "is_anonymous": False})

    def client(self, token="fixture"):
        app = Flask(__name__)
        app.testing = True
        register_apple_one_time_purchase_routes(
            app,
            supabase_url="https://example.supabase.co",
            service_role_key="service-role",
            extract_bearer_token=lambda: token,
            verify_access_token=self.verify,
        )
        return app.test_client()

    def test_flag_defaults_off_and_does_not_contact_apple(self):
        with patch.dict(os.environ, { "APPLE_ONE_TIME_PURCHASES_ENABLED": "" }):
            from apple_one_time_purchases import one_time_purchase_flag_enabled
            self.assertFalse(one_time_purchase_flag_enabled())
        client = self.client()
        config = client.get("/api/apple-purchases/config")
        self.assertEqual(config.status_code, 200)
        self.assertEqual(config.json["enabled"], False)
        self.assertEqual(config.json["products"], [])
        self.assertEqual(config.headers["Cache-Control"], "no-store")
        denied = client.post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        restore = client.post(
            "/api/apple-purchases/restore",
            json={"transaction_id": "123", "product_id": "theme_neon"},
        )
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(restore.status_code, 403)
        self.assertFalse(denied.json["ok"])
        self.lookup_mock.assert_not_called()
        self.rpc_mock.assert_not_called()
        self.verify.assert_not_called()

    def test_flag_word_true_still_requires_apple_configuration(self):
        one_time_purchases_enabled = real_one_time_purchases_enabled
        with patch.dict(os.environ, {"APPLE_ONE_TIME_PURCHASES_ENABLED": "TRUE"}):
            with patch(
                "apple_one_time_purchases.apple_subscription_configuration_status",
                return_value={"sandbox_ready": True, "production_ready": False},
            ):
                self.assertFalse(one_time_purchases_enabled())
            with patch(
                "apple_one_time_purchases.apple_subscription_configuration_status",
                return_value={"sandbox_ready": True, "production_ready": True},
            ):
                self.assertTrue(one_time_purchases_enabled())
        with patch.dict(os.environ, {"APPLE_ONE_TIME_PURCHASES_ENABLED": "1"}):
            with patch(
                "apple_one_time_purchases.apple_subscription_configuration_status",
                return_value={"sandbox_ready": True},
            ):
                self.assertFalse(one_time_purchases_enabled())

    def test_verify_grants_coins_once_and_replays(self):
        self.enabled_mock.return_value = True
        client = self.client()
        first = client.post(
            "/api/apple-purchases/verify",
            json={
                "transaction_id": "123",
                "product_id": "coins_1000",
                "environment": "Production",
            },
        )
        self.assertEqual(first.status_code, 200)
        self.assertTrue(first.json["verified"])
        self.assertFalse(first.json["already_granted"])
        self.assertEqual(first.json["coins"], 1000)
        self.assertEqual(
            self.rpc_mock.call_args.kwargs["json"]["p_coins"],
            1000,
        )
        self.assertEqual(
            self.rpc_mock.call_args.kwargs["json"]["p_item_ids"],
            [],
        )
        self.assertEqual(
            self.rpc_mock.call_args.kwargs["json"]["p_user_id"],
            A,
        )
        self.assertEqual(
            set(self.rpc_mock.call_args.kwargs["headers"]),
            {"apikey", "Authorization", "Content-Type"},
        )
        self.assertNotIn("Prefer", self.rpc_mock.call_args.kwargs["headers"])
        self.rpc_mock.return_value.json.return_value = {
            "status": "replay",
            "balance": 1000,
            "coins": 0,
            "item_ids": [],
            "product_id": "coins_1000",
        }
        second = client.post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(second.status_code, 200)
        self.assertTrue(second.json["already_granted"])
        self.assertEqual(second.json["coins"], 0)

    def test_non_consumable_restore_and_consumable_restore_rejected(self):
        self.enabled_mock.return_value = True
        self.lookup_mock.return_value = (
            "sandbox",
            decoded(productId="theme_neon", type="Non-Consumable", environment="Sandbox"),
        )
        self.rpc_mock.return_value.json.return_value = {
            "status": "granted",
            "balance": 40,
            "coins": 0,
            "item_ids": ["theme_neon"],
            "product_id": "theme_neon",
        }
        client = self.client()
        restored = client.post(
            "/api/apple-purchases/restore",
            json={"transaction_id": "123", "product_id": "theme_neon"},
        )
        self.assertEqual(restored.status_code, 200)
        self.assertEqual(restored.json["item_ids"], ["theme_neon"])
        self.assertTrue(restored.json["restored"])
        self.assertEqual(
            self.rpc_mock.call_args.kwargs["json"]["p_kind"],
            "non_consumable",
        )
        self.lookup_mock.return_value = ("production", decoded())
        rejected = client.post(
            "/api/apple-purchases/restore",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(self.rpc_mock.call_count, 1)

    def test_does_not_grant_on_mismatch_revocation_or_other_account(self):
        self.enabled_mock.return_value = True
        client = self.client()
        self.lookup_mock.return_value = (
            "production",
            decoded(productId="coins_5000"),
        )
        mismatch = client.post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(mismatch.status_code, 409)
        self.lookup_mock.return_value = (
            "production",
            decoded(appAccountToken=B),
        )
        other = client.post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(other.status_code, 409)
        self.lookup_mock.return_value = (
            "production",
            decoded(revocationDate=5),
        )
        revoked = client.post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(revoked.status_code, 409)
        self.assertEqual(revoked.json["status"], "revoked")
        self.assertFalse(revoked.json["permanent"])
        self.assertIn("refund", revoked.json["error"].lower())
        self.assertEqual(self.client(token=None).post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        ).status_code, 401)
        self.rpc_mock.return_value.json.return_value = {"status": "conflict"}
        self.lookup_mock.return_value = ("production", decoded())
        conflict = client.post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(self.rpc_mock.call_count, 1)

    def test_historical_bundle_restores_without_being_sold(self):
        self.enabled_mock.return_value = True
        self.lookup_mock.return_value = (
            "production",
            decoded(productId="bundle_neon", type="Non-Consumable"),
        )
        client = self.client()
        self.assertNotIn("bundle_neon", client.get("/api/apple-purchases/config").json["products"])
        saved = client.post(
            "/api/apple-purchases/restore",
            json={"transaction_id": "123", "product_id": "bundle_neon"},
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(
            self.rpc_mock.call_args.kwargs["json"]["p_item_ids"],
            ["theme_neon", "cursor_orb"],
        )
        self.assertEqual(self.rpc_mock.call_args.kwargs["json"]["p_coins"], 0)

    def test_empty_rpc_body_is_not_treated_as_a_grant(self):
        self.enabled_mock.return_value = True
        self.rpc_mock.return_value.text = "  "
        self.rpc_mock.return_value.json.side_effect = AssertionError("empty body was parsed")
        response = self.client().post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(response.status_code, 503)
        self.assertFalse(response.json["ok"])
        self.assertNotIn("Prefer", self.rpc_mock.call_args.kwargs["headers"])

    def test_permanent_refusal_is_marked_and_account_mismatch_is_not(self):
        self.enabled_mock.return_value = True
        client = self.client()
        self.lookup_mock.return_value = ("production", decoded(bundleId="other.app"))
        refused = client.post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(refused.status_code, 400)
        self.assertTrue(refused.json["permanent"])
        self.lookup_mock.return_value = ("production", decoded(appAccountToken=B))
        mismatch = client.post(
            "/api/apple-purchases/verify",
            json={"transaction_id": "123", "product_id": "coins_1000"},
        )
        self.assertEqual(mismatch.status_code, 409)
        self.assertFalse(mismatch.json["permanent"])
        self.rpc_mock.assert_not_called()


class OneTimeRefundTests(unittest.TestCase):
    def test_refund_and_reversal_are_idempotent_rpc_calls(self):
        from apple_one_time_purchases import apply_one_time_refund_notification
        with patch("apple_one_time_purchases.requests.post") as rpc:
            rpc.return_value.status_code = 200
            rpc.return_value.text = '{"status":"revoked","coin_debt":700,"coins":300}'
            rpc.return_value.json.return_value = {
                "status": "revoked",
                "coin_debt": 700,
                "coins": 300,
                "user_id": A,
            }
            first = apply_one_time_refund_notification(
                supabase_url="https://example.supabase.co",
                service_role_key="service-role",
                notification_type="REFUND",
                product_id="coins_1000",
                transaction_id="123",
                signed_at="2026-01-02T00:00:00+00:00",
            )
            self.assertEqual(first["status"], "revoked")
            self.assertEqual(rpc.call_args.kwargs["json"]["p_revoked"], True)
            self.assertEqual(rpc.call_args.kwargs["json"]["p_product_id"], "coins_1000")
            self.assertIsNone(rpc.call_args.kwargs["json"]["p_original_transaction_id"])
            self.assertNotIn("Prefer", rpc.call_args.kwargs["headers"])
            rpc.return_value.text = '{"status":"replay"}'
            rpc.return_value.json.return_value = {"status": "replay", "coins": 0, "coin_debt": 700}
            again = apply_one_time_refund_notification(
                supabase_url="https://example.supabase.co",
                service_role_key="service-role",
                notification_type="REFUND",
                product_id="coins_1000",
                transaction_id="123",
            )
            self.assertEqual(again["status"], "replay")
            self.assertEqual(again["coins"], 0)
            rpc.return_value.text = '{"status":"restored"}'
            rpc.return_value.json.return_value = {"status": "restored", "coins": 300, "coin_debt": 0}
            restored = apply_one_time_refund_notification(
                supabase_url="https://example.supabase.co",
                service_role_key="service-role",
                notification_type="REFUND_REVERSED",
                product_id="theme_neon",
                transaction_id="123",
            )
            self.assertEqual(restored["status"], "restored")
            self.assertFalse(rpc.call_args.kwargs["json"]["p_revoked"])

    def test_subscription_and_non_refund_notifications_are_left_alone(self):
        from apple_one_time_purchases import apply_one_time_refund_notification
        with patch("apple_one_time_purchases.requests.post") as rpc:
            self.assertIsNone(apply_one_time_refund_notification(
                supabase_url="https://example.supabase.co",
                service_role_key="service-role",
                notification_type="REFUND",
                product_id="nova_ai_plus_monthly",
                transaction_id="123",
            ))
            self.assertIsNone(apply_one_time_refund_notification(
                supabase_url="https://example.supabase.co",
                service_role_key="service-role",
                notification_type="ONE_TIME_CHARGE",
                product_id="coins_1000",
                transaction_id="123",
            ))
            rpc.assert_not_called()

    def test_malformed_refund_id_is_acknowledged_without_pii(self):
        import contextlib
        import io
        from apple_one_time_purchases import apply_one_time_refund_notification
        bad = "refund-id-not-numeric"
        log = io.StringIO()
        with patch("apple_one_time_purchases.requests.post") as rpc:
            with contextlib.redirect_stdout(log):
                result = apply_one_time_refund_notification(
                    supabase_url="https://example.supabase.co",
                    service_role_key="service-role",
                    notification_type="REFUND",
                    product_id="coins_1000",
                    transaction_id=bad,
                )
        self.assertEqual(result["status"], "ignored")
        rpc.assert_not_called()
        self.assertNotIn(bad, log.getvalue())

    def test_missing_three_argument_function_uses_the_two_argument_overload(self):
        from apple_one_time_purchases import apply_one_time_refund_notification
        missing = Mock(status_code=404, text="not found")
        accepted = Mock(status_code=200, text='{"status":"stale"}')
        accepted.json.return_value = {"status": "stale"}
        with patch("apple_one_time_purchases.requests.post", side_effect=[missing, accepted]) as rpc:
            result = apply_one_time_refund_notification(
                supabase_url="https://example.supabase.co",
                service_role_key="service-role",
                notification_type="REFUND",
                product_id="coins_1000",
                transaction_id="123",
                signed_at="2026-01-02T00:00:00+00:00",
            )
        self.assertEqual(result["status"], "stale")
        self.assertEqual(rpc.call_count, 2)
        self.assertEqual(
            rpc.call_args_list[1].kwargs["json"],
            {"p_transaction_id": "123", "p_revoked": True},
        )
        handler = (
            Path(__file__).resolve().parents[1] / "apple_subscriptions.py"
        ).read_text()
        self.assertIn("apply_one_time_refund_notification", handler)
