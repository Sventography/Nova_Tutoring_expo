"""Temporary Night Studio Pro grant stays limited to one verified account."""
import contextlib
import importlib.util
import io
import os
from datetime import datetime, timezone
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import night_studio_temp_grant as grant

ENTRY = Path(__file__).resolve().parents[1] / "server.py"
SPEC = importlib.util.spec_from_file_location("nova_night_studio_temp_grant_server", ENTRY)
backend = importlib.util.module_from_spec(SPEC)
with patch.dict(os.environ, {"PYTHON_DOTENV_DISABLED": "1"}, clear=True), contextlib.redirect_stdout(io.StringIO()):
    SPEC.loader.exec_module(backend)

ALLOWED = grant.ALLOWED_USER_ID
OTHER = "00000000-0000-4000-8000-000000000099"
BEFORE_EXPIRY = datetime(2027, 1, 6, 4, 59, 59, tzinfo=timezone.utc)
AT_EXPIRY = datetime(2027, 1, 6, 5, 0, 0, tzinfo=timezone.utc)
AFTER_EXPIRY = datetime(2027, 1, 6, 5, 0, 1, tzinfo=timezone.utc)
ENTITLEMENT = "/api/night-studio/entitlement"


def build_117_unlocks_pro(payload) -> bool:
    """Mirror Build 117 demoApi + demoTimer + demoStorage entitlement checks."""
    if not payload or not isinstance(payload, dict):
        return False
    status_active = payload.get("status") == "active"
    tier = payload.get("tier")
    tier_present = isinstance(tier, str) and tier != "none" and tier.strip() != ""
    sources = payload.get("sources")
    source_active = isinstance(sources, list) and any(
        isinstance(source, dict) and source.get("active") is True for source in sources
    )
    paid_tier = str(tier or "").strip().lower()
    return (status_active or tier_present or source_active) and paid_tier == "pro"


class NightStudioTempGrantTests(unittest.TestCase):
    def setUp(self):
        self.client = backend.app.test_client()
        self.url = patch.object(backend, "SUPABASE_URL", "https://example.supabase.co")
        self.key = patch.object(backend, "SUPABASE_SERVICE_ROLE_KEY", "fixture-service-role")
        self.url.start()
        self.key.start()
        self.addCleanup(self.url.stop)
        self.addCleanup(self.key.stop)
        self.auth_get = patch.object(backend.requests, "get")
        self.auth_get_mock = self.auth_get.start()
        self.addCleanup(self.auth_get.stop)
        self.clock = patch.object(grant, "utc_now", return_value=BEFORE_EXPIRY)
        self.clock.start()
        self.addCleanup(self.clock.stop)
        self.missing = self.client.get("/api/this-night-studio-route-is-missing")
        self.auth_user({"id": ALLOWED, "is_anonymous": False})

    def auth(self, token="allowed-token"):
        return {"Authorization": "Bearer " + token}

    def auth_user(self, user, status=200):
        response = Mock()
        response.status_code = status
        response.json.return_value = user
        self.auth_get_mock.return_value = response
        self.auth_get_mock.side_effect = None

    def assert_same_404(self, response, baseline=None):
        expected = baseline if baseline is not None else self.missing
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.status_code, expected.status_code)
        self.assertEqual(response.get_data(), expected.get_data())
        self.assertEqual(response.headers.get("Content-Type"), expected.headers.get("Content-Type"))

    def test_allowed_user_gets_build_117_pro_entitlement(self):
        response = self.client.get(
            ENTITLEMENT + "?device_key=install-key-123456",
            headers={**self.auth(), "X-Night-Studio-Device-Key": "install-key-123456"},
        )
        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertTrue(build_117_unlocks_pro(payload))
        self.assertEqual(payload["tier"], "pro")
        self.assertEqual(payload["status"], "active")
        self.assertEqual(payload["subscribed"], True)
        self.assertEqual(response.headers.get("Cache-Control"), "no-store")
        self.auth_get_mock.assert_called_once()
        self.assertEqual(
            self.auth_get_mock.call_args.kwargs["headers"]["Authorization"],
            "Bearer allowed-token",
        )
        self.assertTrue(self.auth_get_mock.call_args.args[0].endswith("/auth/v1/user"))

    def test_client_supplied_id_is_ignored(self):
        self.auth_user({"id": OTHER, "is_anonymous": False})
        response = self.client.get(
            ENTITLEMENT + "?user_id=" + ALLOWED + "&userId=" + ALLOWED,
            headers={**self.auth("other-token"), "X-User-Id": ALLOWED},
        )
        self.assert_same_404(response)
        self.auth_get_mock.assert_called_once()
        self.assertEqual(
            self.auth_get_mock.call_args.kwargs["headers"]["Authorization"],
            "Bearer other-token",
        )

    def test_other_users_and_anonymous_callers_keep_the_404(self):
        cases = [
            ({}, None, 200),
            ({"Authorization": "Bearer invalid-token"}, None, 401),
            ({"Authorization": "Bearer other-token"}, {"id": OTHER, "is_anonymous": False}, 200),
            ({"Authorization": "Bearer anon-token"}, {"id": ALLOWED, "is_anonymous": True}, 200),
            ({"Authorization": "Bearer no-id-token"}, {"is_anonymous": False}, 200),
        ]
        for headers, user, status in cases:
            with self.subTest(headers=headers, user=user):
                self.auth_get_mock.reset_mock()
                self.auth_user(user, status=status)
                self.assert_same_404(self.client.get(ENTITLEMENT, headers=headers))
                if "Authorization" not in headers:
                    self.auth_get_mock.assert_not_called()

    def test_verify_errors_keep_the_404(self):
        self.auth_get_mock.side_effect = RuntimeError("Supabase server configuration is incomplete.")
        self.assert_same_404(self.client.get(ENTITLEMENT, headers=self.auth()))

    def test_other_methods_and_related_night_studio_paths_stay_404(self):
        self.assert_same_404(self.client.post(ENTITLEMENT, headers=self.auth()))
        self.assert_same_404(
            self.client.open(ENTITLEMENT, method="HEAD", headers=self.auth()),
            self.client.open("/api/this-night-studio-route-is-missing", method="HEAD"),
        )
        self.assert_same_404(
            self.client.open(ENTITLEMENT, method="OPTIONS", headers=self.auth()),
            self.client.open("/api/this-night-studio-route-is-missing", method="OPTIONS"),
        )
        for path in (
            "/api/night-studio/plans",
            "/api/night-studio/demo/status",
            "/api/night-studio/demo/heartbeat",
            "/api/night-studio/checkout-session",
            "/api/night-studio/portal-session",
        ):
            with self.subTest(path=path):
                self.assert_same_404(self.client.get(path, headers=self.auth()))

    def test_grant_expires_at_the_cutoff(self):
        with patch.object(grant, "utc_now", return_value=BEFORE_EXPIRY):
            live = self.client.get(ENTITLEMENT, headers=self.auth())
        self.assertEqual(live.status_code, 200)
        self.assertTrue(build_117_unlocks_pro(live.get_json()))

        for stamp in (AT_EXPIRY, AFTER_EXPIRY):
            with self.subTest(stamp=stamp.isoformat()):
                with patch.object(grant, "utc_now", return_value=stamp):
                    self.assert_same_404(self.client.get(ENTITLEMENT, headers=self.auth()))

    def test_existing_unrelated_route_is_unchanged(self):
        response = self.client.get("/api/apple-subscriptions/config")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["ok"])
