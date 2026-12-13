"""Account-bound claim for the Chapter 1 story reward, separate from physical QR redemption."""
import os
import re
from uuid import UUID

import requests
from flask import jsonify, request


def _normalize(value):
    if not isinstance(value, str):
        return ""
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def register_archive_routes(app, *, extract_bearer_token, verify_access_token, headers_for_service, rpc_url, verify_completion_evidence=None, verification_rpc_url=None):
    def result(status, http_status=200, coins=None, debt_paid=None):
        payload = {"status": status}
        if type(coins) is int and coins >= 0:
            payload["coins"] = coins
        if type(debt_paid) is int and debt_paid >= 0:
            payload["debt_paid"] = debt_paid
        response = jsonify(payload)
        response.headers["Cache-Control"] = "no-store, private"
        return response, http_status

    def claim_reward(headers, user_id):
        # The receipt function reports the net credit. A database that only
        # has the older text function still returns its status string.
        urls = [rpc_url]
        if rpc_url.endswith("/nova_complete_archive"):
            urls.insert(0, rpc_url[: -len("nova_complete_archive")] + "nova_archive_reward_receipt")
        response = None
        for index, url in enumerate(urls):
            response = requests.post(url, headers=headers, json={"p_user_id": user_id}, timeout=6)
            if response.status_code == 404 and index < len(urls) - 1:
                continue
            break
        if response is None or not response.ok:
            return None
        body = response.json()
        if isinstance(body, str) and body in ("awarded", "already_awarded", "completed"):
            return {"status": body}
        if isinstance(body, dict) and body.get("status") in ("awarded", "already_awarded", "completed"):
            return body
        return None

    def account_id():
        token = extract_bearer_token()
        user = verify_access_token(token) if token else None
        if not isinstance(user, dict) or user.get("is_anonymous") is True:
            return None
        return user.get("id")

    @app.post("/api/archive/complete")
    def archive_complete():
        # Fixed client phrases are not proof of completion. Fail closed until a
        # trusted, account-bound server verifier is wired into this route.
        if verify_completion_evidence is None or os.getenv("NOVA_ARCHIVE_REWARDS_ENABLED", "").lower() != "true":
            return result("closed", 503)
        if not request.is_json or (request.content_length or 0) > 1024:
            return result("invalid_evidence", 400)
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or (
            _normalize(data.get("recovered")) != "unerased first draft"
            or _normalize(data.get("prompt")) != "ask nova what she got wrong"
        ):
            return result("invalid_evidence", 400)

        try:
            user_id = account_id()
            if not user_id:
                return result("unauthorized", 401)
            if verify_completion_evidence(user_id) is not True:
                return result("invalid_evidence", 403)
            headers = headers_for_service({"Content-Type": "application/json"})
            if not headers:
                return result("unavailable", 503)
            reward = claim_reward(headers, user_id)
            if reward:
                return result(
                    reward["status"],
                    coins=reward.get("coins"),
                    debt_paid=reward.get("debt_paid"),
                )
            app.logger.warning("Archive completion RPC did not award")
        except (requests.RequestException, ValueError):
            app.logger.warning("Archive completion temporarily unavailable")
        return result("unavailable", 503)

    @app.post("/api/archive/verification")
    def archive_verification():
        # Both switches are explicit. Never expose a partially configured claim flow.
        if not verification_rpc_url or any(os.getenv(key, "").lower() != "true" for key in
                ("NOVA_ARCHIVE_REWARDS_ENABLED", "NOVA_ARCHIVE_VERIFICATION_ENABLED")):
            return result("closed", 503)
        if not request.is_json or (request.content_length or 0) > 2048:
            return result("invalid_evidence", 400)
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return result("invalid_evidence", 400)
        action = data.get("action")
        challenge = None
        answer = None
        if action == "answer":
            answer = data.get("answer")
            try:
                challenge = str(UUID(str(data.get("challenge"))))
            except (ValueError, TypeError):
                return result("invalid_evidence", 400)
            if not isinstance(answer, str) or not answer.strip() or len(answer) > 512:
                return result("invalid_evidence", 400)
        elif action != "start":
            return result("invalid_evidence", 400)
        try:
            user_id = account_id()
            if not user_id:
                return result("unauthorized", 401)
            headers = headers_for_service({"Content-Type": "application/json"})
            if not headers:
                return result("unavailable", 503)
            response = requests.post(verification_rpc_url, headers=headers,
                json={"p_user_id": user_id, "p_challenge": challenge, "p_answer": answer}, timeout=6)
            if not response.ok:
                return result("unavailable", 503)
            proof = response.json()
            if not isinstance(proof, dict):
                return result("unavailable", 503)
            status = proof.get("status")
            if status in ("question", "incorrect", "stale", "wait"):
                reply = jsonify({k: proof[k] for k in ("status", "challenge", "question", "step", "total", "retry_after") if k in proof})
                reply.headers["Cache-Control"] = "no-store, private"
                return reply, 200
            if status != "verified":
                return result("invalid_evidence", 403)
            # Database allocation independently checks the verified row.
            reward = claim_reward(headers, user_id)
            if reward:
                return result(
                    reward["status"],
                    coins=reward.get("coins"),
                    debt_paid=reward.get("debt_paid"),
                )
        except (requests.RequestException, ValueError):
            app.logger.warning("Archive verification temporarily unavailable")
        return result("unavailable", 503)
