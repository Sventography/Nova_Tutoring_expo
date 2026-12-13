"""Exercise the release Flask routes using synthetic Auth, database and OpenAI responses."""
import importlib.util
import io
import os
import sys
from contextlib import ExitStack, redirect_stdout
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from ask_privacy import DISCLOSURE

spec = importlib.util.spec_from_file_location("nova_tutoring_api", Path(__file__).parents[1] / "server.py")
api = importlib.util.module_from_spec(spec)
with patch.dict(os.environ, clear=True), patch.dict(sys.modules, {"dotenv": None}):
    spec.loader.exec_module(api)


class AskPrivacyTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        self.client = api.app.test_client()
        self.account = {"id": "owner-a", "app_metadata": {"nova_ai_eligible": True}}
        self.verify = stack.enter_context(patch.object(api.ask_privacy, "verify_user", return_value=self.account))
        self.db = stack.enter_context(patch("ask_privacy.requests"))
        self.db.RequestException = OSError
        stack.enter_context(patch("requests.sessions.Session.request", side_effect=AssertionError("external I/O")))
        self.rows = {}
        self.revision = "fixture-revision"
        def read(url, headers, params, timeout):
            owner = params["user_id"].removeprefix("eq.")
            return Mock(**{"json.return_value": [{"disclosure_version": self.rows[owner], "memory_revision": self.revision}] if owner in self.rows else []})
        def put(url, params, headers, json, timeout):
            self.rows[json["user_id"]] = json["disclosure_version"]
            return Mock()
        def remove(url, headers, params, timeout):
            self.rows.pop(params["user_id"].removeprefix("eq."), None)
            return Mock()
        self.db.get.side_effect = read
        self.db.post.side_effect = put
        self.db.delete.side_effect = remove
        self.provider = stack.enter_context(patch.object(api, "openai_client"))
        completion = SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="Fixture answer."))], usage=None)
        self.provider.chat.completions.create.return_value = completion
        self.provider.moderations.create.return_value = SimpleNamespace(
            results=[SimpleNamespace(flagged=False, categories={})]
        )
        stack.enter_context(patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": "1"}))
        self.plan = stack.enter_context(patch.object(api, "resolve_ai_entitlement", return_value={"plan_id": "free", "question_limit": 5}))
        stack.enter_context(patch.multiple(api, SUPABASE_URL="https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY="fixture"))
        stack.enter_context(patch.object(api.requests, "get", return_value=Mock(status_code=200, **{"json.return_value": []})))
        self.save = stack.enter_context(patch.object(api.requests, "post", return_value=Mock(status_code=200, **{"json.return_value": True})))
        stack.enter_context(patch.object(api, "fetch_profile_ask_settings", return_value=(0, "free", api.ASK_PERSONALITY_FREE)))
        self.reserve = stack.enter_context(patch.object(api, "reserve_ai_question", return_value={"allowed": True, "request_id": "fixture"}))
        stack.enter_context(patch.object(api, "finalize_ai_question", return_value={"finalized": True, "questions_used": 1}))
        self.release = stack.enter_context(patch.object(api, "release_ai_question"))
        self.guest = stack.enter_context(patch.object(api, "_guest_ai_key_hash_from_request"))
        self.auth = {"Authorization": "Bearer fixture", "X-Nova-AI-Disclosure": DISCLOSURE}
        self.body = {"question": "Synthetic study question", "history": [], "archive_client_managed": True}

    def test_unknown_guest_anonymous_and_untrusted_metadata_never_reach_data_or_provider(self):
        for path in ("/ask", "/api/ask"):
            self.assertEqual(self.client.post(path, json=self.body).status_code, 401)
            for user in [
                {"id": "learner", "user_metadata": {"nova_ai_eligible": True}},
                {"id": "learner", "app_metadata": {"nova_ai_eligible": "true"}},
                {"id": "learner", "is_anonymous": True, "app_metadata": {"nova_ai_eligible": True}},
            ]:
                self.verify.return_value = user
                self.assertIn(self.client.post(path, headers=self.auth, json=self.body).status_code, (401, 403))
        self.assertEqual(self.client.get("/api/ask/guest-usage").status_code, 403)
        self.guest.assert_not_called()
        self.db.get.assert_not_called()
        self.plan.assert_not_called()
        self.provider.chat.completions.create.assert_not_called()

    def test_versioned_scoped_grant_withdrawal_and_both_aliases(self):
        url = "/api/ask/consent"
        self.rows["other"] = DISCLOSURE
        self.assertFalse(self.client.get(url, headers=self.auth).json["granted"])
        self.assertEqual(self.client.post("/ask", headers=self.auth, json=self.body).status_code, 403)
        self.plan.assert_not_called()
        for payload in ({"disclosure_version": "old", "allow": True}, {"disclosure_version": DISCLOSURE, "allow": False}):
            self.assertEqual(self.client.put(url, headers=self.auth, json=payload).status_code, 400)
        self.assertTrue(self.client.put(url, headers=self.auth, json={"disclosure_version": DISCLOSURE, "allow": True}).json["granted"])
        self.assertEqual(self.client.post("/ask", headers={"Authorization":"Bearer fixture"}, json=self.body).status_code, 403)
        self.assertEqual(self.client.post("/ask", headers=self.auth, json={**self.body, "attachments":["fixture"]}).status_code, 400)
        self.assertEqual(self.client.post("/ask", headers=self.auth, json={**self.body, "history":[{"role":"user","content":{"file":"hidden"}}]}).status_code, 400)
        self.assertEqual(self.client.post("/ask", headers=self.auth, json={**self.body, "question": "a"*12_001}).status_code, 413)
        for path in ("/ask", "/api/ask"):
            response = self.client.post(path, headers=self.auth, json=self.body)
            self.assertEqual(response.status_code, 200, response.json)
            self.assertEqual(response.json["answer"], "Fixture answer.")
        self.assertEqual(self.provider.chat.completions.create.call_count, 2)
        self.assertEqual(self.save.call_count, 2)
        self.assertTrue(all(call.kwargs["json"]["p_owner"] == "owner-a" for call in self.save.call_args_list))
        self.account["app_metadata"] = {}
        self.assertFalse(self.client.delete(url, headers=self.auth).json["granted"])
        self.assertEqual(self.rows, {"other": DISCLOSURE})
        self.account["app_metadata"] = {"nova_ai_eligible": True}
        self.assertEqual(self.client.post("/api/ask", headers=self.auth, json=self.body).status_code, 403)
        self.assertEqual(self.provider.chat.completions.create.call_count, 2)

    def test_withdrawal_during_request_releases_quota_and_stops_compaction(self):
        self.rows["owner-a"] = DISCLOSURE
        def reserved(**kwargs):
            self.rows.clear()
            return {"allowed": True, "request_id": "fixture"}
        self.reserve.side_effect = reserved
        self.assertEqual(self.client.post("/api/ask", headers=self.auth, json=self.body).status_code, 403)
        self.release.assert_called_once()
        self.provider.chat.completions.create.assert_not_called()
        with api.app.test_request_context("/api/ask", headers=self.auth):
            plan = {"older_messages":[{"role":"user", "content":"synthetic history"}]}
            with self.assertRaises(api._AiPermissionChanged):
                api.rebuild_memory_summary("owner-a", 10, plan)
            self.provider.chat.completions.create.assert_not_called()
        self.rows["owner-a"] = DISCLOSURE
        def revoked_after_transfer(**kwargs):
            self.rows.clear()
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="summary"))])
        self.provider.chat.completions.create.side_effect = revoked_after_transfer
        with api.app.test_request_context("/api/ask", headers=self.auth), patch.object(api, "upsert_memory_summary") as persist:
            with self.assertRaises(api._AiPermissionChanged):
                api.rebuild_memory_summary("owner-a", 10, plan)
            persist.assert_not_called()

    def test_atomic_write_and_trim_share_verified_owner_revision_and_receipt(self):
        self.rows["owner-a"] = DISCLOSURE
        with api.app.test_request_context("/api/ask", headers=self.auth), ExitStack() as mocks:
            mocks.enter_context(patch.object(api, "SUPABASE_URL", "https://fixture.invalid"))
            mocks.enter_context(patch.object(api, "SUPABASE_SERVICE_ROLE_KEY", "fixture"))
            post = mocks.enter_context(patch.object(api.requests, "post"))
            lost = api.requests.Timeout("reply lost")
            post.side_effect = [lost, Mock(status_code=200, **{"json.return_value": True})]
            owner, _ = api.ask_privacy.permitted_account()
            self.assertTrue(api.save_memory_turn(owner, "quota-receipt", "question", "answer", 3))
            self.assertEqual(post.call_count, 2)
            self.assertEqual(*post.call_args_list)
            args, kwargs = post.call_args
            self.assertEqual(args, ("https://fixture.invalid/rest/v1/rpc/nova_save_ask_turn",))
            self.assertEqual(kwargs["headers"], api.supabase_headers())
            self.assertEqual({k: v for k, v in kwargs["json"].items() if k != "p_started_at"},
                {"p_owner": owner, "p_revision": self.revision, "p_request": "quota-receipt",
                 "p_question": "question", "p_answer": "answer", "p_limit": 3})

    def test_clear_uses_verified_identity_and_invalidates_inflight_request(self):
        self.rows["owner-a"] = DISCLOSURE
        self.db.post.side_effect = lambda *args, **kw: Mock()
        response = self.client.delete("/api/ask/memory", headers=self.auth)
        self.assertTrue(response.json["cleared"])
        self.assertTrue(self.db.post.call_args.args[0].endswith("/rpc/nova_clear_ask_memory"))
        self.assertEqual(self.db.post.call_args.kwargs["json"], {"p_owner": "owner-a"})
        self.assertEqual(self.client.delete("/api/ask/memory").status_code, 401)
        with api.app.test_request_context("/api/ask", headers=self.auth):
            owner, _ = api.ask_privacy.permitted_account()
            self.revision = "new-after-clear"
            with self.assertRaises(api._AiPermissionChanged):
                api._require_current_ai_permission(owner)
        self.provider.chat.completions.create.assert_not_called()

    def test_profile_diagnostics_do_not_log_the_owner_or_provider_error_body(self):
        private = "fixture-private-account-detail"
        with patch.multiple(api, SUPABASE_URL="https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY="fixture"), \
             patch.object(api.requests, "get", return_value=Mock(status_code=503, text=private)), \
             redirect_stdout(io.StringIO()) as output:
            api.fetch_owned_purchase_skus(private)
            api.fetch_profile_ask_settings(private)
            api.fetch_memory_messages(private, 5)
        self.assertIn("503", output.getvalue())
        self.assertNotIn(private, output.getvalue())

    def test_unavailable_consent_store_stays_closed(self):
        self.db.get.side_effect = OSError("synthetic unavailable")
        self.assertEqual(self.client.post("/api/ask", headers=self.auth, json=self.body).status_code, 503)
        self.plan.assert_not_called()
        self.provider.chat.completions.create.assert_not_called()
