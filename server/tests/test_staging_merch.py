"""Sandbox safety and durable notification capture regressions."""
import os
from unittest.mock import Mock, patch

from flask import Flask

from test_merch_checkout_flow import MerchCheckoutFlowTests, OWNER
from merch_checkout import register_merch_checkout_routes
from staging_checkout import configure_staging_checkout, STAGING_DB, STAGING_ORIGIN


class StagingCaptureTests(MerchCheckoutFlowTests):
    def register(self, app, enabled=True, origin=STAGING_ORIGIN):
        if origin != STAGING_ORIGIN:
            return super().register(app, enabled, origin)
        self.verify.return_value = {"id": OWNER, "email": "fixture@example.invalid",
                                    "app_metadata": {"nova_checkout_sandbox": True}}
        self.notifications = {}
        register_merch_checkout_routes(
            app, supabase_url=STAGING_DB, service_role_key="fixture", stripe_module=self.sdk,
            stripe_secret_key="sk_test_fixture", webhook_secret="whsec_disposable_fixture",
            resend_api_key="", resend_from_email="", shop_owner_email="",
            checkout_enabled=enabled, public_origin=origin, extract_bearer_token=lambda: "token",
            verify_access_token=self.verify, staging_capture=True)

    def read(self, url, **kwargs):
        self.assertTrue(url.startswith(STAGING_DB + "/rest/v1/merch_orders"))
        return self.response([self.order.copy()])

    def rpc(self, url, **kwargs):
        name = url.rsplit("/", 1)[-1]
        p = kwargs.get("json", {})
        if name == "nova_claim_merch_notification":
            key = p["p_kind"]
            old = self.notifications.get(key)
            if old:
                return self.response({"claimed": False, "notification_status": "sent"})
            self.notifications[key] = p
            return self.response({"claimed": True, "payload": p["p_payload"],
                                  "idempotency_key": p["p_idempotency_key"]})
        if name == "nova_complete_merch_notification":
            self.assertTrue(p["p_provider_message_id"].startswith("staging_capture:"))
            return self.response(True)
        return super().rpc(url, **kwargs)

    def test_capture_never_calls_email_and_replay_keeps_two_messages(self):
        self.order["shipping"] = {"email": "fixture@example.invalid"}
        self.assertEqual(self.webhook(self.event()).status_code, 200)
        self.assertEqual(self.webhook(self.event()).status_code, 200)
        self.assertEqual(len(self.notifications), 2)
        self.assertEqual(self.finalizations, 1)
        for call in self.post.call_args_list:
            self.assertTrue(call.args[0].startswith(STAGING_DB + "/rest/v1/rpc/"))
        self.assertEqual(self.client.get('/api/merch/config').json['notification_mode'], 'staging_capture')

    def test_staging_rejects_non_fixture_account(self):
        self.verify.return_value = {"id": OWNER, "email": "fixture@example.invalid"}
        self.assertEqual(self.start().status_code, 403)
        self.sdk.checkout.Session.create.assert_not_called()

    def test_capture_rejects_live_key_or_database_or_email_credentials(self):
        for changes in ({"stripe_secret_key": "sk_live_fixture"},
                        {"supabase_url": "https://production.example.invalid"},
                        {"resend_api_key": "re_fixture"}):
            config = dict(app=Flask(__name__), supabase_url=STAGING_DB, service_role_key="fixture",
                          stripe_module=self.sdk, stripe_secret_key="sk_test_fixture", webhook_secret="whsec_fixture",
                          resend_api_key="", resend_from_email="", shop_owner_email="", public_origin=STAGING_ORIGIN,
                          extract_bearer_token=lambda: None, verify_access_token=self.verify, staging_capture=True)
            config.update(changes)
            with self.assertRaises(RuntimeError):
                register_merch_checkout_routes(**config)

    def test_startup_rejects_other_stripe_sandbox(self):
        self.sdk.Account.retrieve.return_value = Mock(id="acct_wrong")
        with patch.dict(os.environ, {"MERCH_NOTIFICATION_MODE": "staging_capture"}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "different sandbox"):
                configure_staging_checkout(Flask(__name__), base=STAGING_DB, service_key="fixture",
                                           stripe_module=self.sdk, stripe_key="sk_test_fixture", origin=STAGING_ORIGIN)

    def test_disposable_login_and_page_are_private_and_origin_bound(self):
        self.sdk.Account.retrieve.return_value = Mock(id="acct_1S4Ssh5YeINrnXvU")
        user = {"app_metadata": {"nova_checkout_sandbox": True}}
        password = 'fixture-password-' * 4
        app = Flask(__name__)
        with patch.dict(os.environ, {"MERCH_NOTIFICATION_MODE": "staging_capture",
                                     "MERCH_STAGING_TEST_PASSWORD": password}, clear=True), \
                patch('staging_checkout.requests.get', return_value=self.response([{'sku':'nova-sandbox-plush'}])), \
                patch('staging_checkout.requests.post', side_effect=[
                    self.response({'id': OWNER}), self.response({'user': user}),
                    self.response({'user': user, 'access_token': 'test-session-token'})]) as post:
            self.assertTrue(configure_staging_checkout(app, base=STAGING_DB, service_key='fixture',
                            stripe_module=self.sdk, stripe_key='sk_test_fixture', origin=STAGING_ORIGIN))
            client = app.test_client()
            page = client.get('/staging-checkout')
            self.assertEqual(page.status_code, 200)
            self.assertEqual(page.headers['Cache-Control'], 'no-store, private')
            self.assertIn("frame-ancestors 'none'", page.headers['Content-Security-Policy'])
            self.assertNotIn(password.encode(), page.data)
            self.assertEqual(client.post('/staging-checkout/session', json={'password':password}).status_code, 403)
            login = client.post('/staging-checkout/session', json={'password':password}, headers={'Origin':STAGING_ORIGIN})
            self.assertEqual(login.status_code, 200)
            self.assertEqual(login.headers['Cache-Control'], 'no-store, private')
            self.assertEqual(post.call_args_list[0].kwargs['json']['email_confirm'], True)

    def test_default_mode_has_no_fixture_routes_or_provider_calls(self):
        app=Flask(__name__)
        with patch.dict(os.environ, {}, clear=True), patch('staging_checkout.requests.post') as post:
            self.assertFalse(configure_staging_checkout(app, base='',service_key='',stripe_module=None,stripe_key='',origin=''))
            post.assert_not_called()
            self.assertEqual(app.test_client().get('/staging-checkout').status_code,404)
