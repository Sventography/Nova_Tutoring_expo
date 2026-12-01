"""Eligibility and explicit permission for the optional OpenAI tutoring service."""
import requests
from flask import g, jsonify, request

DISCLOSURE = "ask-openai-v1"


class AskPrivacy:
    def __init__(self, bearer, verify_user, table_url, headers):
        self.bearer = bearer
        self.verify_user = verify_user
        self.table_url = table_url
        self.headers = headers

    def account(self):
        token = self.bearer()
        if not token:
            return None, self.denied(401, "AI_ACCOUNT_REQUIRED")
        try:
            user = self.verify_user(token)
        except Exception:
            return None, self.denied(503, "AI_PRIVACY_UNAVAILABLE")
        if not user or not user.get("id") or user.get("is_anonymous"):
            return None, self.denied(401, "AI_ACCOUNT_REQUIRED")
        return user, None

    @staticmethod
    def denied(status, code):
        return jsonify(ok=False, code=code, error="Online tutoring is unavailable. Local learning is available."), status

    @staticmethod
    def eligible(user):
        metadata = user.get("app_metadata")
        return isinstance(metadata, dict) and metadata.get("nova_ai_eligible") is True

    def memory_revision(self, owner):
        response = requests.get(self.table_url, headers=self.headers(), params={
            "select": "disclosure_version,memory_revision", "user_id": f"eq.{owner}",
        }, timeout=8)
        response.raise_for_status()
        rows = response.json()
        if not isinstance(rows, list):
            raise ValueError("Invalid consent response")
        if len(rows) == 1 and rows[0].get("disclosure_version") == DISCLOSURE:
            revision = rows[0].get("memory_revision")
            if not isinstance(revision, str) or not revision:
                raise ValueError("Missing consent revision")
            return revision
        return None

    def permitted_account(self):
        user, failure = self.account()
        if failure:
            return None, failure
        if not self.eligible(user):
            return None, self.denied(403, "AI_INELIGIBLE")
        if request.headers.get("X-Nova-AI-Disclosure") != DISCLOSURE:
            return None, self.denied(403, "AI_CONSENT_REQUIRED")
        try:
            revision = self.memory_revision(user["id"])
            if not revision or revision != getattr(g, "ask_memory_revision", revision):
                return None, self.denied(403, "AI_CONSENT_REQUIRED")
        except (requests.RequestException, ValueError, TypeError, AttributeError):
            return None, self.denied(503, "AI_PRIVACY_UNAVAILABLE")
        g.ask_memory_revision = revision
        return user["id"], None

    def clear_memory(self):
        user, failure = self.account()
        if failure:
            return failure
        try:
            response = requests.post(self.table_url.rsplit("/", 1)[0] + "/rpc/nova_clear_ask_memory",
                                     headers=self.headers(), json={"p_owner": user["id"]}, timeout=10)
            response.raise_for_status()
        except (requests.RequestException, ValueError):
            return self.denied(503, "AI_PRIVACY_UNAVAILABLE")
        return jsonify(ok=True, cleared=True)

    def preference(self):
        user, failure = self.account()
        if failure:
            return failure
        owner = user["id"]
        try:
            if request.method == "DELETE":
                # A former eligible user can still withdraw consent.
                response = requests.delete(self.table_url, headers=self.headers(),
                                           params={"user_id": f"eq.{owner}"}, timeout=8)
                response.raise_for_status()
                granted = False
            elif not self.eligible(user):
                return self.denied(403, "AI_INELIGIBLE")
            elif request.method == "PUT":
                selection = request.get_json(silent=True)
                if selection != {"disclosure_version": DISCLOSURE, "allow": True} or selection["allow"] is not True:
                    return self.denied(400, "AI_CONSENT_REQUIRED")
                response = requests.post(self.table_url, params={"on_conflict": "user_id"},
                    headers=self.headers({"Prefer": "resolution=merge-duplicates"}),
                    json={"user_id": owner, "disclosure_version": DISCLOSURE}, timeout=8)
                response.raise_for_status()
                granted = True
            else:
                granted = self.memory_revision(owner) is not None
        except (requests.RequestException, ValueError, TypeError, AttributeError):
            return self.denied(503, "AI_PRIVACY_UNAVAILABLE")
        response = jsonify(ok=True, disclosure_version=DISCLOSURE, granted=granted)
        response.headers["Cache-Control"] = "no-store"
        return response
