import base64
import json
import time
import contextlib
import importlib.util
import io
import os
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import requests


# Render runs server/server.py directly. Import that entry point, rather than
# the separate payments app exported by server/__init__.py.
entry = Path(__file__).resolve().parents[1] / "server.py"
spec = importlib.util.spec_from_file_location("nova_account_deletion_test_server", entry)
backend = importlib.util.module_from_spec(spec)
with patch.dict(os.environ, {"PYTHON_DOTENV_DISABLED": "1"}, clear=True), contextlib.redirect_stdout(io.StringIO()):
  spec.loader.exec_module(backend)


class AccountDeletionTests(unittest.TestCase):
  owner = "00000000-0000-4000-8000-000000000001"
  other = "00000000-0000-4000-8000-000000000002"
  host = "https://fixture.invalid"
  secret = "fixture-server-secret"
  private_error = "fixture-private-provider-detail"

  def setUp(self):
    self.client = backend.app.test_client()
    self.verified_id = self.owner
    self.bearer = self.fixture_token()
    self.avatar_error = None
    self.erase_result = self.response(200, True)
    self.avatar_names = {f"{self.owner}/avatar.{ext}" for ext in ("jpg", "png", "webp")}
    self.unrelated = {f"{self.other}/avatar.jpg", f"{self.owner}/other.png"}
    self.objects = self.avatar_names | self.unrelated
    self.steps = []
    self.addCleanup(patch.stopall)
    patch.multiple(backend, SUPABASE_URL=self.host, SUPABASE_SERVICE_ROLE_KEY=self.secret).start()
    patch.object(requests.Session, "request", side_effect=self.dispatch).start()

  def fixture_token(self, **fields):
    now = int(time.time())
    claims = {"sub": self.owner, "iat": now, "amr": [{"method": "password", "timestamp": now}], **fields}
    payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    return "fixture." + payload + ".fixture"

  @staticmethod
  def response(status, data):
    return Mock(status_code=status, json=Mock(return_value=data), text=AccountDeletionTests.private_error)

  def dispatch(self, method, url, **options):
    self.assertTrue(url.startswith(self.host + "/"))
    endpoint = url[len(self.host):]
    self.steps.append(endpoint)
    if endpoint == "/auth/v1/user":
      self.assertEqual(method.lower(), "get")
      self.assertEqual(options["headers"]["Authorization"], f"Bearer {self.bearer}")
      return self.response(200, {"id": self.verified_id})
    self.assertEqual(options["headers"]["Authorization"], f"Bearer {self.secret}")
    if endpoint == "/rest/v1/rpc/nova_erase_account_data":
      self.assertEqual(method.lower(), "post")
      self.assertEqual(options["json"], {"p_owner": self.owner})
      return self.erase_result
    self.assertEqual(method.lower(), "delete")
    if endpoint == "/storage/v1/object/avatars":
      names = options["json"]["prefixes"]
      self.assertCountEqual(names, self.avatar_names)
      if self.avatar_error:
        if isinstance(self.avatar_error, Exception):
          raise self.avatar_error
        return self.avatar_error
      removed = self.objects.intersection(names)
      self.objects.difference_update(names)
      return self.response(200, [{"name": name} for name in removed])
    self.assertEqual(endpoint, f"/auth/v1/admin/users/{self.owner}")
    return self.response(200, {})

  def delete(self, **extra):
    return self.client.post("/api/account/delete", json={"confirmation": "DELETE_MY_ACCOUNT", **extra},
                            headers={"Authorization": f"Bearer {self.bearer}"})

  def test_delete_all_owner_avatar_formats_before_data_and_login(self):
    response = self.delete(user_id=self.other, avatar=f"{self.other}/avatar.jpg")
    self.assertEqual(response.get_json(), {"ok": True, "deleted": True})
    self.assertEqual(self.objects, self.unrelated)
    self.assertEqual(self.steps, [
      "/auth/v1/user", "/storage/v1/object/avatars", "/rest/v1/rpc/nova_erase_account_data",
      f"/auth/v1/admin/users/{self.owner}",
    ])

  def test_invalid_authenticated_id_or_missing_confirmation_cannot_delete(self):
    self.verified_id = "../another-owner"
    self.assertEqual(self.delete().status_code, 401)
    self.assertEqual(self.steps, ["/auth/v1/user"])
    self.assertEqual(self.delete(confirmation="").status_code, 400)
    self.assertEqual(self.steps, ["/auth/v1/user"])

  def test_recent_password_proof_required_even_for_a_freshly_issued_token(self):
    now = int(time.time())
    for claims in [
      {"amr": []}, {"amr": None}, {"amr": [{"method": "recovery", "timestamp": now}]},
      {"amr": [{"method": "password", "timestamp": now - 3600}]},
      {"amr": [{"method": "password", "timestamp": now + 3600}]},
      {"amr": [{"method": "password", "timestamp": True}]}, {"sub": self.other},
    ]:
      with self.subTest(claims=claims):
        self.steps.clear()
        self.bearer = self.fixture_token(**claims)
        self.assertEqual(self.delete().status_code, 403)
        self.assertEqual(self.steps, ["/auth/v1/user"])

  def test_partial_storage_failure_preserves_login_and_can_retry(self):
    self.objects.remove(f"{self.owner}/avatar.png")
    self.avatar_error = requests.Timeout(self.private_error)
    with self.assertLogs(backend.app.logger, level="WARNING") as logs:
      failed = self.delete()
    self.assertEqual(failed.status_code, 500)
    self.assertFalse(failed.get_json()["ok"])
    self.assertEqual(self.steps, ["/auth/v1/user", "/storage/v1/object/avatars"])
    for private in (self.owner, self.secret, self.private_error):
      self.assertNotIn(private, str(logs.output) + failed.get_data(as_text=True))
    self.avatar_error = None
    self.assertTrue(self.delete().get_json()["deleted"])
    self.assertEqual(self.objects, self.unrelated)

  def test_already_absent_files_and_explicit_missing_bucket(self):
    self.objects = set(self.unrelated)
    self.assertTrue(self.delete().get_json()["deleted"])
    self.avatar_error = self.response(404, {"code": "NoSuchBucket"})
    self.assertTrue(self.delete().get_json()["deleted"])
    self.assertEqual(self.objects, self.unrelated)

  def test_generic_not_found_denial_or_malformed_success_is_incomplete(self):
    for status, data in ((404, {}), (403, {"code": "AccessDenied"}), (200, {})):
      with self.subTest(status=status, data=data):
        self.steps.clear()
        self.avatar_error = self.response(status, data)
        with self.assertLogs(backend.app.logger, level="WARNING"):
          self.assertFalse(self.delete().get_json()["ok"])
        self.assertEqual(self.steps, ["/auth/v1/user", "/storage/v1/object/avatars"])

  def test_unconfirmed_database_erasure_preserves_login_for_retry(self):
    for status, data in [(404, {}), (200, []), (200, False), (503, None)]:
      with self.subTest(status=status, data=data):
        self.erase_result = self.response(status, data)
        self.steps.clear()
        with self.assertLogs(backend.app.logger, level="WARNING"):
          self.assertEqual(self.delete().status_code, 500)
        self.assertEqual(self.steps[-1], "/rest/v1/rpc/nova_erase_account_data")
    self.erase_result = self.response(200, True)
    self.assertTrue(self.delete().get_json()["deleted"])
