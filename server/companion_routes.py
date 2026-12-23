"""Server-checked companion bond, hints, and cosmetics.

The client never supplies points, token counts, prices, or hint text.
"""
import os
import json
import re
import requests
from flask import jsonify, request
from wallet_routes import uuid_string

BOND_IDS = {
    "companion:nova_bunny", "companion:balloons", "companion:hearts", "companion:sleepy_moon",
    "companion:star_blow", "companion:star_explode", "companion:star_throw", "companion:party_3d",
    "companion:party_3d_2", "companion:coins_rain", "companion:reading_buddy",
}
COSMETIC_IDS = {"cosmetic:aurora-burst", "cosmetic:night-keepsake", "cosmetic:satellite-banner"}
HINT_SOURCES = {"best_friend", "legendary_quest"}
HINT_KINDS = {"riddle", "quest", "quiz"}
STAGING_URL = "https://gouhhltupxaycuysdtrw.supabase.co"


def _closed(supabase_url):
    target = (supabase_url or "").rstrip("/")
    allowed = os.getenv("NOVA_WALLET_SUPABASE_URL", STAGING_URL).rstrip("/")
    enabled = os.getenv("NOVA_COMPANION_INTERACTIONS_ENABLED", "").strip().lower() == "true"
    return target != allowed or not re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co", target) or not enabled


def bond_public(data):
    if not isinstance(data, dict) or data.get("status") not in ("applied", "capped", "not_owned", "invalid"):
        raise ValueError("Invalid bond result")
    points = data.get("points")
    level = data.get("level")
    awarded = data.get("awarded")
    if type(points) is not int or not 0 <= points <= 120:
        raise ValueError("Invalid bond points")
    if type(level) is not int or not 1 <= level <= 6:
        raise ValueError("Invalid bond level")
    if type(awarded) is not int or not 0 <= awarded <= 3:
        raise ValueError("Invalid bond award")
    return {"status": data["status"], "points": points, "level": level, "awarded": awarded}


def hint_public(data, spend=False):
    if not isinstance(data, dict):
        raise ValueError("Invalid hint result")
    status = data.get("status")
    allowed = {"spent", "insufficient"} if spend else {"granted", "ready", "spent", "ineligible"}
    if status not in allowed:
        raise ValueError("Invalid hint status")
    tokens = data.get("tokens")
    if type(tokens) is not int or tokens not in (0, 1):
        raise ValueError("Invalid hint tokens")
    if status in ("granted", "ready") and tokens != 1:
        raise ValueError("A ready hint is one token")
    if status in ("spent", "insufficient", "ineligible") and tokens != 0:
        raise ValueError("No token remains")
    out = {"status": status, "tokens": tokens}
    if spend:
        hint = data.get("hint")
        if not isinstance(hint, str) or len(hint) > 240:
            raise ValueError("Invalid hint text")
        if status == "insufficient" and hint:
            raise ValueError("Empty wallet cannot return a hint")
        out["hint"] = hint
    return out


def cosmetic_public(data):
    if not isinstance(data, dict) or data.get("status") not in ("applied", "owned", "insufficient", "unavailable"):
        raise ValueError("Invalid cosmetic result")
    balance = data.get("balance")
    item = data.get("item_id")
    if type(balance) is not int or balance < 0:
        raise ValueError("Invalid balance")
    if not isinstance(item, str) or item not in COSMETIC_IDS and data["status"] != "unavailable":
        raise ValueError("Invalid cosmetic")
    if data["status"] == "unavailable" and item not in COSMETIC_IDS and item != "":
        raise ValueError("Invalid cosmetic")
    return {"status": data["status"], "balance": balance, "item_id": item if item in COSMETIC_IDS else ""}


def register_companion_routes(app, *, supabase_url, extract_bearer_token, verify_access_token, headers_for_service):
    def reply(value, code=200):
        response = jsonify(value)
        response.headers["Cache-Control"] = "no-store, private"
        return response, code

    def owner_or_error():
        if _closed(supabase_url):
            return None, reply({"status": "closed"}, 503)
        if not request.is_json or (request.content_length or 0) > 512:
            return None, reply({"status": "invalid"}, 400)
        raw = request.stream.read(513)
        if len(raw) > 512:
            return None, reply({"status": "invalid"}, 413)
        try:
            body = json.loads(raw)
        except (ValueError, TypeError):
            return None, reply({"status": "invalid"}, 400)
        if not isinstance(body, dict):
            return None, reply({"status": "invalid"}, 400)
        try:
            token = extract_bearer_token()
            user = verify_access_token(token) if token else None
            if not isinstance(user, dict) or user.get("is_anonymous") is True:
                return None, reply({"status": "unauthorized"}, 401)
            return (uuid_string(user.get("id")), body), None
        except (ValueError, TypeError):
            return None, reply({"status": "unauthorized"}, 401)
        except (requests.RequestException, RuntimeError):
            return None, reply({"status": "unavailable"}, 503)

    def call(operation, arguments, sanitize):
        try:
            headers = headers_for_service({"Content-Type": "application/json"})
            if not headers:
                return reply({"status": "unavailable"}, 503)
            response = requests.post(
                supabase_url.rstrip("/") + "/rest/v1/rpc/" + operation,
                headers=headers, json=arguments, timeout=(3, 8), allow_redirects=False,
            )
            if response.status_code != 200:
                return reply({"status": "unavailable"}, 503)
            return reply(sanitize(response.json()))
        except (requests.RequestException, ValueError, TypeError, KeyError):
            app.logger.warning("Companion service unavailable")
            return reply({"status": "unavailable"}, 503)

    @app.post("/api/companions/bond")
    def companion_bond():
        parsed, error = owner_or_error()
        if error:
            return error
        owner, body = parsed
        if set(body) != {"companion_id", "kind"}:
            return reply({"status": "invalid"}, 400)
        companion = body["companion_id"].replace("-", "_") if isinstance(body.get("companion_id"), str) else ""
        if companion not in BOND_IDS or body.get("kind") not in ("tap", "pet", "activity"):
            return reply({"status": "invalid"}, 400)
        return call("nova_record_companion_bond", {
            "p_user_id": owner, "p_companion_id": companion, "p_kind": body["kind"],
        }, bond_public)

    @app.post("/api/companions/hint/claim")
    def companion_hint_claim():
        parsed, error = owner_or_error()
        if error:
            return error
        owner, body = parsed
        if set(body) != {"source"} or body.get("source") not in HINT_SOURCES:
            return reply({"status": "invalid"}, 400)
        return call("nova_companion_claim_hint", {"p_user_id": owner, "p_source": body["source"]}, hint_public)

    @app.post("/api/companions/hint/spend")
    def companion_hint_spend():
        parsed, error = owner_or_error()
        if error:
            return error
        owner, body = parsed
        if set(body) != {"kind"} or body.get("kind") not in HINT_KINDS:
            return reply({"status": "invalid"}, 400)
        return call(
            "nova_companion_spend_hint",
            {"p_user_id": owner, "p_kind": body["kind"]},
            lambda data: hint_public(data, spend=True),
        )

    @app.post("/api/companions/cosmetic")
    def companion_cosmetic():
        parsed, error = owner_or_error()
        if error:
            return error
        owner, body = parsed
        if set(body) != {"item_id"} or body.get("item_id") not in COSMETIC_IDS:
            return reply({"status": "invalid"}, 400)
        return call("nova_buy_companion_cosmetic", {
            "p_user_id": owner, "p_item_id": body["item_id"],
        }, cosmetic_public)
