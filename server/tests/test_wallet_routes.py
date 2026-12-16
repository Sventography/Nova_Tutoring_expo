"""Isolated adapter tests; no real HTTP, credentials, or database writes."""
import os
import unittest
from unittest.mock import Mock, patch
import requests
from flask import Flask
from wallet_routes import STAGING_URL, register_wallet_routes, quiz_public, buy_public, night_public, NIGHT_RECALL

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

    def test_lesson_receipt_and_identity(self):
        path = "/api/wallet/lesson"
        body = {"lesson_id": "science-shadow"}
        with patch.dict(os.environ, {"NOVA_LESSON_REWARDS_ENABLED": ""}):
            self.assertEqual(self.client().post(path, json=body).status_code, 503)
        with patch.dict(os.environ, {"NOVA_LESSON_REWARDS_ENABLED": "true"}):
            c = self.client()
            self.assertEqual(self.client(token=None).post(path, json=body).status_code, 401)
            for bad in ({**body, "amount": 5}, {**body, "user_id": B}, {"lesson_id": "  "}):
                self.assertEqual(c.post(path, json=bad).status_code, 400)
            self.rpc.assert_not_called()
            for kind, amount in (("applied", 5), ("applied", 2), ("duplicate", 0)):
                reply = {**body, "status": kind, "coins_awarded": amount, "balance": 15}
                self.rpc.return_value.json.return_value = {**reply, "private": 1}
                self.assertEqual(c.post(path, json=body).json, reply)
                self.assertEqual(self.rpc.call_args.kwargs["json"], {"p_user_id": A, "p_lesson_id": "science-shadow"})
            for kind, amount in (("applied", 6), ("applied", True), ("duplicate", 5)):
                self.rpc.return_value.json.return_value = {**body, "status": kind, "coins_awarded": amount, "balance": 90}
                self.assertEqual(c.post(path, json=body).status_code, 503)

    def test_preparsed_json_request_and_body_limit(self):
        client = self.client()
        @client.application.before_request
        def read_json_first():
            from flask import request
            request.get_json(silent=True)
        path = "/api/wallet/quiz/start"
        self.assertEqual(client.post(path, json=START).status_code, 200)
        self.assertEqual(client.post(path, json={**START, "request_id": "bad"}).status_code, 400)
        self.assertEqual(client.post(path, json={**START, "topic_id": "a" * 3000}).status_code, 413)
        self.assertEqual(self.rpc.call_count, 1)

    def test_mismatched_lesson_receipt_is_rejected(self):
        with patch.dict(os.environ, {"NOVA_LESSON_REWARDS_ENABLED": "true"}):
            self.rpc.return_value.json.return_value = {"lesson_id":"science-ice", "status":"applied", "balance":8, "coins_awarded":5}
            self.assertEqual(self.client().post("/api/wallet/lesson", json={"lesson_id":"science-shadow"}).status_code, 503)

    def test_quiz_debt_and_reward_consistency(self):
        partial = {"status":"answered","correct":True,"coins_awarded":2,"debt_paid":3,
                   "perfect_bonus":0,"balance":12,"next":{**QUESTION,"step":2,"correct_count":1}}
        self.assertEqual(quiz_public(partial), partial)
        for patch_data in ({"debt_paid":4},{"balance":1},{"perfect_bonus":1},
                           {"status":"duplicate","coins_awarded":0},{"coins_awarded":6,"debt_paid":0},
                           {"perfect_bonus":49,"perfect_debt_paid":2,"next":COMPLETE,"balance":99}):
            with self.assertRaises(ValueError):
                quiz_public({**partial, **patch_data})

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

    def test_night_studio_net_credit(self):
        receipt = {"lesson_id": "photo-1", "status": "applied", "balance": 12}
        self.assertEqual(night_public(receipt), receipt)
        self.assertEqual(night_public(dict(receipt, net_coins=3, private_field=7)), dict(receipt, net_coins=3))
        for case in ({"net_coins": -1}, {"net_coins": 9}, {"net_coins": True},
                     {"net_coins": 3, "balance": 2}, {"net_coins": 1, "status": "duplicate"}):
            with self.assertRaises(ValueError):
                night_public({**receipt, **case})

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

if __name__ == "__main__":
    unittest.main()
