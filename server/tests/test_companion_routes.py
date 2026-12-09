"""Companion routes reject client-supplied rewards and stay closed unless enabled."""
import os
import unittest
from unittest.mock import Mock, patch
import requests
from flask import Flask
from companion_routes import STAGING_URL, register_companion_routes, bond_public, hint_public, cosmetic_public

OWNER = "00000000-0000-4000-8000-000000000001"
SECRET = "SECRET-ANSWER"


class CompanionRouteTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"NOVA_COMPANION_INTERACTIONS_ENABLED": "true"})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.post = patch("companion_routes.requests.post")
        self.rpc = self.post.start()
        self.addCleanup(self.post.stop)
        self.rpc.return_value.status_code = 200
        self.rpc.return_value.json.return_value = {"status": "applied", "points": 3, "level": 1, "awarded": 3}
        self.verify = Mock(return_value={"id": OWNER, "is_anonymous": False})

    def client(self, url=STAGING_URL, token="fixture", headers=True):
        app = Flask(__name__)
        app.testing = True
        register_companion_routes(app, supabase_url=url, extract_bearer_token=lambda: token,
            verify_access_token=self.verify, headers_for_service=lambda extra: extra if headers else None)
        return app.test_client()

    def test_closed_without_flag(self):
        with patch.dict(os.environ, {"NOVA_COMPANION_INTERACTIONS_ENABLED": ""}):
            response = self.client().post("/api/companions/hint/claim", json={"source": "best_friend"})
        self.assertEqual(response.status_code, 503)
        self.rpc.assert_not_called()

    def test_bond_rejects_client_points(self):
        response = self.client().post("/api/companions/bond", json={
            "companion_id": "companion:nova_bunny", "kind": "tap", "points": 120,
        })
        self.assertEqual(response.status_code, 400)
        self.rpc.assert_not_called()

    def test_bond_uses_verified_owner(self):
        response = self.client().post("/api/companions/bond", json={"companion_id": "companion:nova-bunny", "kind": "pet"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.rpc.call_args.kwargs["json"]["p_user_id"], OWNER)
        self.assertEqual(self.rpc.call_args.kwargs["json"]["p_companion_id"], "companion:nova_bunny")
        self.assertNotIn("points", self.rpc.call_args.kwargs["json"])

    def test_hint_spend_hides_unexpected_fields(self):
        self.rpc.return_value.json.return_value = {
            "status": "spent", "tokens": 0, "hint": "Read it again. This hint does not contain the answer.",
            "answer": SECRET, "points": 999,
        }
        response = self.client().post("/api/companions/hint/spend", json={"kind": "riddle", "answer": SECRET})
        self.assertEqual(response.status_code, 400)
        self.rpc.return_value.json.return_value = {
            "status": "spent", "tokens": 0, "hint": "Read it again. This hint does not contain the answer.",
        }
        response = self.client().post("/api/companions/hint/spend", json={"kind": "riddle"})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(SECRET, response.get_data(as_text=True))
        self.assertNotIn("answer", response.json)

    def test_cosmetic_price_is_not_accepted_from_the_client(self):
        response = self.client().post("/api/companions/cosmetic", json={"item_id": "cosmetic:aurora-burst", "price": 1})
        self.assertEqual(response.status_code, 400)
        self.rpc.assert_not_called()

    def test_anonymous_session_is_rejected(self):
        self.verify.return_value = {"id": OWNER, "is_anonymous": True}
        response = self.client().post("/api/companions/hint/claim", json={"source": "best_friend"})
        self.assertEqual(response.status_code, 401)
        self.rpc.assert_not_called()

    def test_sanitizers_reject_inflated_rewards(self):
        with self.assertRaises(ValueError):
            bond_public({"status": "applied", "points": 500, "level": 6, "awarded": 3})
        with self.assertRaises(ValueError):
            hint_public({"status": "granted", "tokens": 4})
        with self.assertRaises(ValueError):
            cosmetic_public({"status": "applied", "balance": 1, "item_id": "companion:aetherwyrm"})
        self.assertEqual(hint_public({"status": "ineligible", "tokens": 0}, spend=False)["tokens"], 0)


if __name__ == "__main__":
    unittest.main()
