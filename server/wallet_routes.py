"""Staging-only authenticated adapter for the verified wallet SQL operations.

No generic grant endpoint. Auth identifies the account; the database determines
prices, answers, rewards, caps, idempotency and balances.
"""
import json
import os
import re
from uuid import UUID
from pathlib import Path

import requests
from flask import jsonify, request


# Deliberate defense in depth until a reviewed production cutover.
STAGING_URL = "https://gouhhltupxaycuysdtrw.supabase.co"
MAX_BODY = 2048
NIGHT_RECALL = json.loads(Path(__file__).with_name("night_studio_recall.json").read_text())

# Each status has its own public contract. In particular, a question must
# never carry correctness, reward or answer-key fields from a future RPC change.
QUIZ_FIELDS = {
    "question": ("attempt_id", "topic_id", "question_id", "step", "total", "prompt", "choices", "correct_count"),
    "complete": ("attempt_id", "correct_count", "total"),
    "active_attempt": ("attempt_id", "topic_id"),
    "answered": ("correct", "coins_awarded", "perfect_bonus", "balance", "next"),
    "duplicate": ("correct", "coins_awarded", "balance", "next"),
    **{status: () for status in ("expired", "unavailable", "invalid", "attempt_limit", "stale")},
}
BUY_FIELDS = {
    "applied": ("balance", "transaction_id", "item_id"),
    "owned": ("balance",),
    "insufficient": ("balance",),
    "unavailable": ("balance",),
    "price_changed": ("balance",),
}


def uuid_string(value):
    if not isinstance(value, str) or len(value) > 36:
        raise ValueError("Invalid ID")
    return str(UUID(value))


def _public_fields(value, contracts):
    if not isinstance(value, dict):
        raise ValueError("Unexpected RPC result")
    status = value.get("status")
    if not isinstance(status, str) or status not in contracts:
        raise ValueError("Unexpected RPC status")
    fields = contracts[status]
    if not all(field in value for field in fields):
        raise ValueError("Incomplete RPC result")
    return {"status": status, **{field: value[field] for field in fields}}


def _integer(value, low=0, high=None):
    if type(value) is not int or value < low or (high is not None and value > high):
        raise ValueError("Unexpected integer")
    return value


def quiz_public(value, nested=False):
    out = _public_fields(value, QUIZ_FIELDS)
    status = out["status"]
    if nested and status not in ("question", "complete", "expired", "unavailable"):
        raise ValueError("Unexpected next quiz status")
    for field in ("attempt_id", "question_id"):
        if field in out:
            out[field] = uuid_string(out[field])
    if "topic_id" in out and (not isinstance(out["topic_id"], str) or
                              not re.fullmatch(r"[a-z0-9_-]{1,100}", out["topic_id"])):
        raise ValueError("Unexpected topic")
    if "total" in out:
        _integer(out["total"], 20, 20)
    if "step" in out:
        _integer(out["step"], 1, out["total"])
    if "correct_count" in out:
        _integer(out["correct_count"], 0, out["total"])
    if status == "question":
        if not isinstance(out["prompt"], str) or not out["prompt"].strip():
            raise ValueError("Unexpected prompt")
        choices = out["choices"]
        if (not isinstance(choices, list) or len(choices) != 4 or
                not all(isinstance(c, str) and c.strip() for c in choices) or
                len(set(choices)) != 4):
            raise ValueError("Unexpected choices")
    if status in ("answered", "duplicate"):
        if type(out["correct"]) is not bool:
            raise ValueError("Unexpected correctness")
        _integer(out["coins_awarded"])
        _integer(out["balance"])
        if "perfect_bonus" in out:
            _integer(out["perfect_bonus"])
        if "debt_paid" in value:
            out["debt_paid"] = _integer(value["debt_paid"], 0)
        if "perfect_debt_paid" in value:
            out["perfect_debt_paid"] = _integer(value["perfect_debt_paid"], 0)
        answer = out["coins_awarded"] + out.get("debt_paid", 0)
        perfect = out.get("perfect_bonus", 0) + out.get("perfect_debt_paid", 0)
        if status == "duplicate" and (answer or perfect or value.get("perfect_bonus", 0)):
            raise ValueError("Replay cannot award additional coins")
        if answer > 5 or perfect > 50 or out["coins_awarded"] + out.get("perfect_bonus", 0) > out["balance"]:
            raise ValueError("Invalid quiz credit")
        if not out["correct"] and (
            out["coins_awarded"] or out.get("perfect_bonus", 0)
            or out.get("debt_paid", 0) or out.get("perfect_debt_paid", 0)
        ):
            raise ValueError("Incorrect answer cannot award coins")
        out["next"] = quiz_public(out["next"], nested=True)
        if perfect and (out["next"]["status"] != "complete" or out["next"]["correct_count"] != 20):
            raise ValueError("Bonus requires a completed perfect quiz")
    if "island_quiz_xp" in value and status in ("complete", "question"):
        out["island_quiz_xp"] = _integer(value["island_quiz_xp"], 0, 90)
    return out


def buy_public(value):
    out = _public_fields(value, BUY_FIELDS)
    _integer(out["balance"])
    if out["status"] == "applied":
        out["transaction_id"] = uuid_string(out["transaction_id"])
        if not isinstance(out["item_id"], str) or not re.fullmatch(r"[a-zA-Z0-9_.:-]{1,160}", out["item_id"]):
            raise ValueError("Unexpected purchase item")
    return out


def night_public(value):
    out = _public_fields(value, {
        "applied": ("lesson_id", "balance"), "duplicate": ("lesson_id", "balance"), "note_pending": (),
    })
    if "balance" in out:
        _integer(out["balance"])
        if out["lesson_id"] not in NIGHT_RECALL:
            raise ValueError("Unknown lesson receipt")
        if "net_coins" in value:
            limit = min(out["balance"], 8) if out["status"] == "applied" else 0
            out["net_coins"] = _integer(value["net_coins"], 0, limit)
    return out


class IncorrectRecall(ValueError):
    pass


def register_wallet_routes(app, *, supabase_url, extract_bearer_token,
                           verify_access_token, headers_for_service):
    def response(payload, code=200):
        reply = jsonify(payload)
        reply.headers["Cache-Control"] = "no-store, private"
        return reply, code

    def run(flag, allowed_keys, required_keys, operation, params, sanitize):
        # Production requires a deliberate matching project allowlist plus the
        # feature flag. A copied flag alone cannot activate another project.
        target = (supabase_url or "").rstrip("/")
        allowed = os.getenv("NOVA_WALLET_SUPABASE_URL", STAGING_URL).rstrip("/")
        if (target != allowed or not re.fullmatch(r"https://[a-z0-9]{20}\.supabase\.co", target) or
                os.getenv(flag, "").strip().lower() != "true"):
            return response({"status": "closed"}, 503)
        if not request.is_json:
            return response({"status": "invalid"}, 400)
        if request.content_length is not None and request.content_length > MAX_BODY:
            return response({"status": "invalid"}, 413)
        try:
            token = extract_bearer_token()
            user = verify_access_token(token) if token else None
            if not isinstance(user, dict) or user.get("is_anonymous") is True:
                return response({"status": "unauthorized"}, 401)
            try:
                account = uuid_string(user.get("id"))
            except (ValueError, TypeError):
                return response({"status": "unauthorized"}, 401)
        except (requests.RequestException, RuntimeError, ValueError, TypeError):
            return response({"status": "unavailable"}, 503)
        try:
            # Reuse the cached JSON bytes if an earlier Flask handler already
            # parsed a length-bounded request. Keep chunked requests bounded too.
            raw = (request.get_data(cache=True) if request.content_length is not None
                   else request.stream.read(MAX_BODY + 1))
            if len(raw) > MAX_BODY:
                return response({"status": "invalid"}, 413)
            body = json.loads(raw)
            if not isinstance(body, dict) or not required_keys <= body.keys() or not body.keys() <= allowed_keys:
                if operation == "nova_begin_verified_quiz":
                    app.logger.warning("Quiz start rejected: request fields")
                return response({"status": "invalid"}, 400)
            arguments = params(body)
        except IncorrectRecall:
            return response({"status": "incorrect"})
        except (ValueError, TypeError, KeyError) as error:
            if operation == "nova_begin_verified_quiz":
                reason = "JSON" if isinstance(error, json.JSONDecodeError) else (
                    "topic" if str(error) == "Invalid topic" else "request ID"
                )
                app.logger.warning("Quiz start rejected: %s", reason)
            return response({"status": "invalid"}, 400)
        try:
            headers = headers_for_service({"Content-Type": "application/json"})
            if not headers:
                return response({"status": "unavailable"}, 503)
            result = requests.post(
                target + "/rest/v1/rpc/" + operation,
                headers=headers, json={"p_user_id": account, **arguments},
                timeout=(3, 8), allow_redirects=False,
            )
            if result.status_code != 200:
                return response({"status": "unavailable"}, 503)
            receipt = sanitize(result.json())
            if operation == "nova_complete_discovery_lesson" and receipt["lesson_id"] != body["lesson_id"]:
                raise ValueError("Mismatched lesson receipt")
            return response(receipt)
        except (requests.RequestException, RuntimeError, ValueError, TypeError, KeyError):
            app.logger.warning("Verified wallet operation unavailable")
            return response({"status": "unavailable"}, 503)

    def start_params(body):
        topic = body["topic_id"]
        if not isinstance(topic, str) or not re.fullmatch(r"[a-z0-9_-]{1,100}", topic):
            raise ValueError("Invalid topic")
        return {"p_topic_id": topic, "p_request_id": uuid_string(body["request_id"])}

    def current_params(body):
        return {"p_attempt_id": uuid_string(body["attempt_id"])}

    def answer_params(body):
        choice = body["choice"]
        if type(choice) is not int or not 1 <= choice <= 4:
            raise ValueError("Invalid choice")
        return {**current_params(body), "p_question_id": uuid_string(body["question_id"]), "p_choice": choice}

    def buy_params(body):
        item = body["item_id"]
        if not isinstance(item, str) or not re.fullmatch(r"[a-zA-Z0-9_.:-]{1,160}", item):
            raise ValueError("Invalid item")
        return {"p_item_id": item, "p_max_coins": _integer(body["max_coins"], 1, 2147483647)}

    @app.post("/api/wallet/lesson")
    def verified_lesson():
        def arguments(body):
            lesson = body["lesson_id"]
            if not isinstance(lesson, str) or not re.fullmatch(r"[a-z0-9-]{1,80}", lesson):
                raise ValueError("Invalid lesson")
            return {"p_lesson_id": lesson}

        def receipt(value):
            fields = ("lesson_id", "balance", "coins_awarded")
            result = _public_fields(value, {"applied": fields, "duplicate": fields})
            arguments(result)
            _integer(result["balance"])
            limit = min(5, result["balance"]) if result["status"] == "applied" else 0
            _integer(result["coins_awarded"], 0, limit)
            return result

        keys = {"lesson_id"}
        return run("NOVA_LESSON_REWARDS_ENABLED", keys, keys, "nova_complete_discovery_lesson",
                   arguments, receipt)

    @app.post("/api/wallet/quiz/start")
    def verified_quiz_start():
        keys = {"topic_id", "request_id"}
        return run("NOVA_VERIFIED_QUIZ_ENABLED", keys, keys, "nova_begin_verified_quiz", start_params, quiz_public)

    @app.post("/api/wallet/quiz/current")
    def verified_quiz_current():
        keys = {"attempt_id"}
        return run("NOVA_VERIFIED_QUIZ_ENABLED", keys, keys, "nova_quiz_current", current_params, quiz_public)

    @app.post("/api/wallet/quiz/answer")
    def verified_quiz_answer():
        keys = {"attempt_id", "question_id", "choice"}
        return run("NOVA_VERIFIED_QUIZ_ENABLED", keys, keys, "nova_claim_quiz_reward", answer_params, quiz_public)

    @app.post("/api/wallet/purchase")
    def verified_wallet_purchase():
        keys = {"item_id", "max_coins"}
        return run("NOVA_VERIFIED_COIN_SHOP_ENABLED", keys, keys, "nova_wallet_buy", buy_params, buy_public)

    def night_params(body):
        lesson = body["lesson_id"]
        choice = _integer(body["choice"], 0, 2)
        if not isinstance(lesson, str) or lesson not in NIGHT_RECALL:
            raise ValueError("Unknown lesson")
        if NIGHT_RECALL[lesson] != choice:
            raise IncorrectRecall()
        return {"p_lesson_id": lesson}

    @app.post("/api/wallet/night-studio")
    def verified_night_studio():
        keys = {"lesson_id", "choice"}
        return run("NOVA_NIGHT_STUDIO_REWARDS_ENABLED", keys, keys, "nova_night_studio_reward", night_params, night_public)


    def offer_public(value):
        out = _public_fields(value, {
            "offer": ("itemId", "originalCoinPrice", "discountedCoinPrice", "dateKey"), "none": (),
        })
        if out["status"] == "offer":
            if not isinstance(out["itemId"], str) or not re.fullmatch(r"[a-zA-Z0-9_.:-]{1,160}", out["itemId"]):
                raise ValueError("Invalid offer ID")
            if not isinstance(out["dateKey"], str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", out["dateKey"]):
                raise ValueError("Invalid offer date")
            _integer(out["discountedCoinPrice"], 1, _integer(out["originalCoinPrice"], 1))
        return out

    @app.post("/api/wallet/offer")
    def verified_wallet_offer():
        return run("NOVA_VERIFIED_COIN_SHOP_ENABLED", set(), set(), "nova_wallet_offer", lambda _: {}, offer_public)
