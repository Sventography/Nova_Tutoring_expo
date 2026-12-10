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
        if status == "duplicate" and out["coins_awarded"] != 0:
            raise ValueError("Replay cannot award additional coins")
        if not out["correct"] and (out["coins_awarded"] or out.get("perfect_bonus", 0)):
            raise ValueError("Incorrect answer cannot award coins")
        out["next"] = quiz_public(out["next"], nested=True)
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
            raw = request.stream.read(MAX_BODY + 1)
            if len(raw) > MAX_BODY:
                return response({"status": "invalid"}, 413)
            body = json.loads(raw)
            if not isinstance(body, dict) or not required_keys <= body.keys() or not body.keys() <= allowed_keys:
                return response({"status": "invalid"}, 400)
            arguments = params(body)
        except IncorrectRecall:
            return response({"status": "incorrect"})
        except (ValueError, TypeError, KeyError):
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
            return response(sanitize(result.json()))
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

    def _prompts(value):
        if not isinstance(value, list) or len(value) != 2:
            raise ValueError("Unexpected prompts")
        prompts = []
        for item in value:
            if not isinstance(item, dict) or set(item) != {"prompt", "choices"}:
                raise ValueError("Unexpected prompt")
            prompt = item["prompt"]
            choices = item["choices"]
            if not isinstance(prompt, str) or not prompt.strip():
                raise ValueError("Unexpected prompt")
            if (not isinstance(choices, list) or len(choices) != 4 or len(set(choices)) != 4 or
                    not all(isinstance(choice, str) and choice.strip() for choice in choices)):
                raise ValueError("Unexpected choices")
            prompts.append({"prompt": prompt, "choices": choices})
        return prompts

    def _flame(streak):
        if streak <= 0:
            return 0
        if streak == 1:
            return 1
        if streak < 4:
            return 2
        if streak < 7:
            return 3
        if streak < 14:
            return 4
        return 5

    CAPSULE_FIELDS = {
        "quiz": ("note_id", "prompts"),
        "none": (),
        "applied": ("note_id", "balance", "coins_awarded"),
        "duplicate": ("note_id", "balance", "coins_awarded"),
        "incorrect": ("note_id",),
    }
    CAMPFIRE_FIELDS = {
        **{status: ("streak", "logs_held", "best", "flame", "balance")
           for status in ("ready", "applied", "duplicate", "held", "insufficient")},
        "unavailable": (),
    }
    BOSS_COSMETIC = {
        "silent-film": "cosmetic:boss-film-slate",
        "moon-outpost": "cosmetic:boss-lunar-pin",
        "music-studio": "cosmetic:boss-score-ribbon",
        "art-exhibition": "cosmetic:boss-gallery-frame",
    }
    BOSS_FIELDS = {
        "quiz": ("adventure_id", "prompts"),
        "incorrect": ("adventure_id",),
        **{status: ("adventure_id", "cosmetic", "chapter") for status in ("cleared", "applied", "duplicate")},
    }

    def capsule_public(value):
        out = _public_fields(value, CAPSULE_FIELDS)
        if "note_id" in out and (not isinstance(out["note_id"], str) or
                                 not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", out["note_id"])):
            raise ValueError("Unexpected note")
        if out["status"] == "quiz":
            out["prompts"] = _prompts(out["prompts"])
        if "balance" in out:
            _integer(out["balance"])
        if out["status"] == "applied" and out["coins_awarded"] != 12:
            raise ValueError("Unexpected capsule reward")
        if out["status"] == "duplicate" and out["coins_awarded"] != 0:
            raise ValueError("Replay cannot award additional coins")
        if "coins_awarded" in out:
            _integer(out["coins_awarded"])
        return out

    def campfire_public(value):
        out = _public_fields(value, CAMPFIRE_FIELDS)
        if out["status"] == "unavailable":
            return out
        _integer(out["balance"])
        _integer(out["streak"])
        _integer(out["logs_held"], 0, 1)
        _integer(out["best"])
        if out["best"] < out["streak"] or out["flame"] != _flame(out["streak"]):
            raise ValueError("Unexpected campfire")
        return out

    def boss_public(value):
        out = _public_fields(value, BOSS_FIELDS)
        adventure = out.get("adventure_id")
        if adventure not in BOSS_COSMETIC:
            raise ValueError("Unexpected adventure")
        if out["status"] == "quiz":
            out["prompts"] = _prompts(out["prompts"])
        if "cosmetic" in out and out["cosmetic"] != BOSS_COSMETIC[adventure]:
            raise ValueError("Unexpected cosmetic")
        if "chapter" in out and out["chapter"] != 2:
            raise ValueError("Unexpected chapter")
        return out

    def capsule_params(body):
        if not body:
            return {}
        if set(body) != {"note_id", "choices"}:
            raise ValueError("Invalid capsule")
        note = body["note_id"]
        choices = body["choices"]
        if not isinstance(note, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", note):
            raise ValueError("Invalid note")
        if (not isinstance(choices, list) or len(choices) != 2 or
                any(type(choice) is not int or not 0 <= choice <= 3 for choice in choices)):
            raise ValueError("Invalid choices")
        return {"p_note_id": note, "p_a": choices[0], "p_b": choices[1]}

    def campfire_params(body):
        if not body:
            return {"p_action": "state"}
        if set(body) == {"action"} and body["action"] == "buy-log":
            return {"p_action": "buy-log"}
        raise ValueError("Invalid campfire")

    def boss_params(body):
        adventure = body["adventure_id"]
        if adventure not in BOSS_COSMETIC:
            raise ValueError("Invalid adventure")
        if set(body) == {"adventure_id"}:
            return {"p_adventure_id": adventure}
        choices = body.get("choices")
        if set(body) != {"adventure_id", "choices"}:
            raise ValueError("Invalid boss")
        if (not isinstance(choices, list) or len(choices) != 2 or
                any(type(choice) is not int or not 0 <= choice <= 3 for choice in choices)):
            raise ValueError("Invalid choices")
        return {"p_adventure_id": adventure, "p_a": choices[0], "p_b": choices[1]}

    @app.post("/api/wallet/time-capsule")
    def verified_time_capsule():
        return run("NOVA_TIME_CAPSULE_ENABLED", {"note_id", "choices"}, set(), "nova_time_capsule", capsule_params, capsule_public)

    @app.post("/api/wallet/campfire")
    def verified_campfire():
        return run("NOVA_CAMPFIRE_ENABLED", {"action"}, set(), "nova_campfire", campfire_params, campfire_public)

    @app.post("/api/wallet/boss")
    def verified_adventure_boss():
        return run("NOVA_ADVENTURE_BOSS_ENABLED", {"adventure_id", "choices"}, {"adventure_id"}, "nova_adventure_boss", boss_params, boss_public)
