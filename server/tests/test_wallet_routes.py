"""Isolated adapter tests; no real HTTP, credentials, or database writes."""
import os
import unittest
from unittest.mock import Mock, patch
import requests
from flask import Flask
from wallet_routes import STAGING_URL, register_wallet_routes, quiz_public, buy_public, NIGHT_RECALL

A = "00000000-0000-4000-8000-000000000001"
B = "00000000-0000-4000-8000-000000000002"
C = "00000000-0000-4000-8000-000000000003"
START = {"topic_id":"math","request_id":B}
ANSWER = {"attempt_id":B,"question_id":C,"choice":2}
QUESTION = {"status":"question","attempt_id":B,"topic_id":"math","question_id":C,"step":1,"total":20,"correct_count":0,"prompt":"What is 2 + 2?","choices":["1","2","3","4"]}
COMPLETE = {"status":"complete","attempt_id":B,"correct_count":20,"total":20}

class WalletRoutesTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"NOVA_VERIFIED_QUIZ_ENABLED":"true","NOVA_VERIFIED_COIN_SHOP_ENABLED":"true","NOVA_NIGHT_STUDIO_REWARDS_ENABLED":"true"})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.post = patch("wallet_routes.requests.post")
        self.rpc = self.post.start()
        self.addCleanup(self.post.stop)
        self.rpc.return_value.status_code = 200
        self.rpc.return_value.json.return_value = {**QUESTION,"correct_index":2,"correct":True,"balance":100,"coins_awarded":5}
        self.verify = Mock(return_value={"id":A,"is_anonymous":False})

    def client(self, url=STAGING_URL, token="fixture", headers=True):
        app = Flask(__name__)
        app.testing = True
        register_wallet_routes(app, supabase_url=url,
            extract_bearer_token=lambda:token, verify_access_token=self.verify,
            headers_for_service=lambda extra:extra if headers else None)
        return app.test_client()

    def test_disabled_by_default(self):
        with patch.dict(os.environ, {"NOVA_VERIFIED_QUIZ_ENABLED":"","NOVA_VERIFIED_COIN_SHOP_ENABLED":""}):
            c=self.client()
            self.assertEqual(c.post("/api/wallet/quiz/start",json=START).status_code,503)
            self.assertEqual(c.post("/api/wallet/purchase",json={"item_id":"lamp","max_coins":30}).status_code,503)
        self.rpc.assert_not_called()
        self.verify.assert_not_called()

    def test_night_studio_checks_recalls_and_uses_verified_identity(self):
        c = self.client()
        path = "/api/wallet/night-studio"
        lesson = "photo-1"
        answer = NIGHT_RECALL[lesson]
        self.assertEqual(c.post(path, json={"lesson_id": lesson, "choice": (answer + 1) % 3}).json, {"status": "incorrect"})
        self.assertEqual(c.post(path, json={"lesson_id": lesson, "choice": answer, "amount": 80}).status_code, 400)
        self.assertEqual(self.client(token=None).post(path, json={"lesson_id": lesson, "choice": answer}).status_code, 401)
        self.rpc.assert_not_called()
        for status in ("applied", "duplicate"):
            self.rpc.return_value.json.return_value = {"status": status, "lesson_id": lesson, "balance": 45}
            self.assertEqual(c.post(path, json={"lesson_id": lesson, "choice": answer}).json["status"], status)
            self.assertEqual(self.rpc.call_args.kwargs["json"], {"p_user_id": A, "p_lesson_id": lesson})

    def test_nonstaging_blocked_even_if_enabled(self):
        self.assertEqual(self.client("https://production.example.invalid").post("/api/wallet/quiz/start",json=START).json["status"],"closed")
        self.rpc.assert_not_called()

    def test_start_uses_authenticated_account_and_allowlist(self):
        r=self.client().post("/api/wallet/quiz/start",json=START)
        self.assertEqual(r.status_code,200)
        self.assertNotIn("correct_index",r.json)
        self.assertEqual(r.json,QUESTION)
        self.assertEqual(r.headers["Cache-Control"],"no-store, private")
        self.assertEqual(self.rpc.call_args.kwargs["json"],{"p_user_id":A,"p_topic_id":"math","p_request_id":B})
        self.assertFalse(self.rpc.call_args.kwargs["allow_redirects"])

    def test_forged_fields_rejected(self):
        c=self.client()
        for path, body in [
            ("/api/wallet/quiz/start",{**START,"user_id":C}),
            ("/api/wallet/quiz/answer",{**ANSWER,"correct":True}),
            ("/api/wallet/purchase",{"item_id":"lamp","price":0}),
            ("/api/wallet/purchase",{"item_id":"lamp","amount":50000}),
        ]:
            self.assertEqual(c.post(path,json=body).status_code,400)
        self.rpc.assert_not_called()

    def test_no_token_and_anonymous_denied(self):
        self.assertEqual(self.client(token=None).post("/api/wallet/quiz/start",json=START).status_code,401)
        self.verify.return_value={"id":A,"is_anonymous":True}
        self.assertEqual(self.client().post("/api/wallet/quiz/start",json=START).status_code,401)
        self.rpc.assert_not_called()

    def test_answer_passes_choice_not_correctness_and_filters_nested(self):
        self.rpc.return_value.json.return_value={"status":"answered","correct":False,"coins_awarded":0,"perfect_bonus":0,"balance":10,"next":{**QUESTION,"step":2,"correct_index":1,"bank_id":"secret","correct":True,"coins_awarded":5}}
        r=self.client().post("/api/wallet/quiz/answer",json=ANSWER)
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json["coins_awarded"],0)
        self.assertNotIn("correct_index",r.json["next"])
        self.assertNotIn("bank_id",r.json["next"])
        self.assertEqual(r.json["next"],{**QUESTION,"step":2})
        self.assertEqual(self.rpc.call_args.kwargs["json"],{"p_user_id":A,"p_attempt_id":B,"p_question_id":C,"p_choice":2})

    def test_current_resume(self):
        r=self.client().post("/api/wallet/quiz/current",json={"attempt_id":B})
        self.assertEqual(r.status_code,200)
        self.assertEqual(self.rpc.call_args.kwargs["json"],{"p_user_id":A,"p_attempt_id":B})

    def test_purchase_uses_catalog_only(self):
        self.rpc.return_value.json.return_value={"status":"owned","balance":10,"internal":"secret"}
        r=self.client().post("/api/wallet/purchase",json={"item_id":"lamp","max_coins":30})
        self.assertEqual(r.json,{"status":"owned","balance":10})
        self.assertEqual(self.rpc.call_args.kwargs["json"],{"p_user_id":A,"p_item_id":"lamp","p_max_coins":30})

    def test_purchase_does_not_require_shop_metadata_but_requires_account(self):
        self.rpc.return_value.json.return_value = {"status": "owned", "balance": 10}
        self.verify.return_value = {"id": A, "app_metadata": {"nova_ai_eligible": True}}
        self.assertEqual(self.client().post("/api/wallet/purchase", json={"item_id": "lamp", "max_coins": 30}).status_code, 200)
        self.rpc.reset_mock()
        self.verify.return_value = {"id": A, "is_anonymous": True}
        self.assertEqual(self.client().post("/api/wallet/purchase", json={"item_id": "lamp", "max_coins": 30}).status_code, 401)
        self.assertEqual(self.client(token=None).post("/api/wallet/purchase", json={"item_id": "lamp", "max_coins": 30}).status_code, 401)
        self.rpc.assert_not_called()

    def test_invalid_input(self):
        c=self.client()
        for body in [{**ANSWER,"choice":True},{**ANSWER,"choice":5},{**ANSWER,"attempt_id":"bad"},{}]:
            self.assertEqual(c.post("/api/wallet/quiz/answer",json=body).status_code,400)
        self.assertEqual(c.post("/api/wallet/quiz/start",json={"topic_id":"x"*3000,"request_id":B}).status_code,413)
        self.assertEqual(c.post("/api/wallet/quiz/start",data="not json",content_type="application/json").status_code,400)
        self.rpc.assert_not_called()

    def test_rpc_failures_are_generic(self):
        c=self.client()
        self.rpc.return_value.status_code=302
        self.assertEqual(c.post("/api/wallet/quiz/start",json=START).json,{"status":"unavailable"})
        self.rpc.side_effect=requests.Timeout("private internal detail")
        self.assertEqual(c.post("/api/wallet/quiz/start",json=START).json,{"status":"unavailable"})

    def test_missing_credentials_and_bad_response(self):
        self.assertEqual(self.client(headers=False).post("/api/wallet/quiz/start",json=START).status_code,503)
        self.rpc.assert_not_called()
        self.rpc.return_value.json.return_value={"status":"unexpected","secret":"private"}
        self.assertEqual(self.client().post("/api/wallet/quiz/start",json=START).json,{"status":"unavailable"})

    def test_missing_url_is_closed(self):
        self.assertEqual(self.client(None).post("/api/wallet/quiz/start",json=START).json,{"status":"closed"})
        self.rpc.assert_not_called()

    def test_sql_quiz_status_contracts(self):
        fixtures = [
            QUESTION, COMPLETE,
            {"status":"active_attempt","attempt_id":B,"topic_id":"math"},
            {"status":"answered","correct":True,"coins_awarded":5,"perfect_bonus":50,"balance":150,"next":COMPLETE},
            {"status":"duplicate","correct":True,"coins_awarded":0,"balance":150,"next":COMPLETE},
            *({"status":s} for s in ("expired","unavailable","invalid","attempt_limit","stale")),
        ]
        for fixture in fixtures:
            with self.subTest(status=fixture["status"]):
                self.assertEqual(quiz_public(fixture),fixture)

    def test_sql_purchase_status_contracts(self):
        fixtures = [
            {"status":"applied","balance":70,"transaction_id":C,"item_id":"theme:neon"},
            *({"status":s,"balance":10} for s in ("owned","insufficient","unavailable")),
        ]
        for fixture in fixtures:
            with self.subTest(status=fixture["status"]):
                self.assertEqual(buy_public(fixture),fixture)
        # An inconsistent ledger replay without ownership must not be reported as a purchase.
        with self.assertRaises(ValueError):
            buy_public({"status":"duplicate","balance":70,"transaction_id":C})

    def test_question_rejects_malformed_required_fields(self):
        for fixture in [
            {"status":"question"},
            {**QUESTION,"attempt_id":"invalid"},
            {**QUESTION,"step":True},
            {**QUESTION,"step":21},
            {**QUESTION,"total":19},
            {**QUESTION,"prompt":""},
            {**QUESTION,"choices":["1","1","2","3"]},
            {**QUESTION,"choices":["1","2",None,"4"]},
        ]:
            with self.subTest(fixture=fixture):
                with self.assertRaises(ValueError):
                    quiz_public(fixture)

    def test_bad_answer_receipts_fail_closed(self):
        valid = {"status":"answered","correct":True,"coins_awarded":5,"perfect_bonus":0,"balance":15,"next":QUESTION}
        for fixture in [
            {**valid,"correct":1},
            {**valid,"balance":-1},
            {**valid,"coins_awarded":True},
            {**valid,"correct":False},
            {**valid,"status":"duplicate"},
            {**valid,"next":{"status":"answered"}},
            {**valid,"next":None},
        ]:
            with self.subTest(fixture=fixture):
                with self.assertRaises(ValueError):
                    quiz_public(fixture)
        self.rpc.return_value.json.return_value={**valid,"next":None}
        self.assertEqual(self.client().post("/api/wallet/quiz/answer",json=ANSWER).status_code,503)

    def test_malformed_purchase_receipt_fails_closed(self):
        self.rpc.return_value.json.return_value={"status":"applied","balance":0}
        self.assertEqual(self.client().post("/api/wallet/purchase",json={"item_id":"lamp","max_coins":30}).status_code,503)
        for fixture in [{"status":"owned","balance":True},{"status":"owned","balance":-1},
                        {"status":"applied","balance":0,"transaction_id":"bad","item_id":"lamp"}]:
            with self.assertRaises(ValueError):
                buy_public(fixture)

    def test_evening_wallet_is_flagged_idempotent_and_strips_answers(self):
        c = self.client()
        for path, body in (
            ("/api/wallet/time-capsule", {}),
            ("/api/wallet/campfire", {}),
            ("/api/wallet/boss", {"adventure_id": "silent-film"}),
        ):
            self.assertEqual(c.post(path, json=body).status_code, 503)
        self.rpc.assert_not_called()

        prompts = [
            {"prompt": "Which title?", "choices": ["A", "B", "C", "D"]},
            {"prompt": "Which line?", "choices": ["1", "2", "3", "4"]},
        ]
        with patch.dict(os.environ, {
            "NOVA_TIME_CAPSULE_ENABLED": "true",
            "NOVA_CAMPFIRE_ENABLED": "true",
            "NOVA_ADVENTURE_BOSS_ENABLED": "true",
        }):
            self.assertEqual(c.post("/api/wallet/time-capsule", json={"note_id": "n1", "choices": [0, 1], "coins": 500}).status_code, 400)
            self.assertEqual(c.post("/api/wallet/campfire", json={"action": "buy-log", "balance": 9999}).status_code, 400)
            self.assertEqual(c.post("/api/wallet/boss", json={"adventure_id": "silent-film", "correct": True}).status_code, 400)
            self.rpc.assert_not_called()

            self.rpc.return_value.json.return_value = {
                "status": "quiz", "note_id": "older-note", "prompts": prompts, "correct_a": 0, "correct_b": 1,
            }
            quiz = c.post("/api/wallet/time-capsule", json={})
            self.assertEqual(quiz.status_code, 200)
            self.assertNotIn("correct_a", quiz.json)
            self.assertEqual(quiz.json["prompts"], prompts)
            self.assertEqual(self.rpc.call_args.kwargs["json"], {"p_user_id": A})

            self.rpc.return_value.json.return_value = {
                "status": "applied", "note_id": "older-note", "balance": 112, "coins_awarded": 12,
            }
            paid = c.post("/api/wallet/time-capsule", json={"note_id": "older-note", "choices": [0, 1]})
            self.assertEqual(paid.json["coins_awarded"], 12)
            self.assertEqual(self.rpc.call_args.kwargs["json"], {"p_user_id": A, "p_note_id": "older-note", "p_a": 0, "p_b": 1})
            self.rpc.return_value.json.return_value = {
                "status": "duplicate", "note_id": "older-note", "balance": 112, "coins_awarded": 12,
            }
            self.assertEqual(c.post("/api/wallet/time-capsule", json={"note_id": "older-note", "choices": [0, 1]}).status_code, 503)

            self.rpc.return_value.json.return_value = {
                "status": "applied", "streak": 2, "logs_held": 1, "best": 2, "flame": 2, "balance": 60,
            }
            bought = c.post("/api/wallet/campfire", json={"action": "buy-log"})
            self.assertEqual(bought.json["status"], "applied")
            self.assertEqual(bought.json["balance"], 60)
            self.assertNotIn("price", bought.json)
            self.assertEqual(self.rpc.call_args.kwargs["json"]["p_user_id"], A)
            self.assertEqual(self.rpc.call_args.kwargs["json"]["p_action"], "buy-log")
            self.rpc.return_value.json.return_value = {
                "status": "duplicate", "streak": 2, "logs_held": 1, "best": 2, "flame": 2, "balance": 20,
            }
            self.assertEqual(c.post("/api/wallet/campfire", json={"action": "buy-log"}).json["balance"], 20)

            self.rpc.return_value.json.return_value = {
                "status": "quiz", "adventure_id": "silent-film", "prompts": prompts, "correct_a": 0,
            }
            opened = c.post("/api/wallet/boss", json={"adventure_id": "silent-film"})
            self.assertEqual(opened.status_code, 200)
            self.assertNotIn("correct_a", opened.json)
            self.rpc.return_value.json.return_value = {
                "status": "applied", "adventure_id": "silent-film", "cosmetic": "cosmetic:boss-film-slate", "chapter": 2,
            }
            cleared = c.post("/api/wallet/boss", json={"adventure_id": "silent-film", "choices": [0, 0]})
            self.assertEqual(cleared.json["chapter"], 2)
            self.assertEqual(self.rpc.call_args.kwargs["json"]["p_user_id"], A)
            self.rpc.return_value.json.return_value = {
                "status": "duplicate", "adventure_id": "silent-film", "cosmetic": "cosmetic:boss-film-slate", "chapter": 2,
            }
            self.assertEqual(c.post("/api/wallet/boss", json={"adventure_id": "silent-film", "choices": [0, 0]}).json["status"], "duplicate")
            self.assertEqual(self.client(token=None).post("/api/wallet/boss", json={"adventure_id": "silent-film"}).status_code, 401)

if __name__ == "__main__":
    unittest.main()
