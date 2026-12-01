#!/usr/bin/env python3
import os
import json
import time
import hashlib
import random
from datetime import datetime, timezone
from typing import List, Dict, Any

import requests
from flask import Flask, request, jsonify
from flask_cors import CORS

# --------------------------- Env loading (backend-only) ---------------------------


def load_server_env():
    """
    Load secrets from server/env/.env.server if present.
    Keeps Expo from auto-reading server secrets in the root.
    """
    try:
        from dotenv import load_dotenv

        env_file = os.getenv("SERVER_ENV_FILE", "server/env/.env.server")
        if os.path.exists(env_file):
            load_dotenv(env_file, override=False)
    except Exception:
        # dotenv optional — if missing, skip
        pass


load_server_env()

# --------------------------- Config ---------------------------

# Supabase config (server-side only)
SUPABASE_URL = (os.getenv("SUPABASE_URL", "") or "").rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
if not SUPABASE_SERVICE_ROLE_KEY:
    # Fallback to anon if service role not set (okay for /auth/v1/user)
    SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_ANON_KEY", "").strip()

# Flask bind
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "5055"))

# Optional “external” base for logs/health (not required by app)
APP_FRONTEND_URL = os.getenv("APP_FRONTEND_URL", "").strip()

# CORS
CORS_ALLOW_ORIGIN = os.getenv("CORS_ALLOW_ORIGIN", "*").strip() or "*"


# --------------------------- App ---------------------------
app = Flask(__name__)
CORS(
    app,
    resources={r"/*": {"origins": CORS_ALLOW_ORIGIN}},
    supports_credentials=True,
)

# --------------------------- Utils ---------------------------


def jerr(msg: str, code: int = 400):
    return jsonify({"error": msg}), code


def norm(s: str) -> str:
    return (s or "").strip().lower()


# Very small offline judge for sample teasers
def offline_teaser_check(teaser: str, answer: str) -> Dict[str, Any]:
    t = norm(teaser)
    a = norm(answer)

    if "keys" in t and "open locks" in t:
        ok = ("keyboard" in a) or ("piano" in a)
        return {
            "correct": ok,
            "feedback": "keyboard or piano" if ok else "Think of keys that type or play.",
            "coins_awarded": 5 if ok else 0,
        }

    if ("speak without a mouth" in t) or ("hear without ears" in t):
        ok = "echo" in a
        return {
            "correct": ok,
            "feedback": "echo" if ok else "It repeats you in canyons.",
            "coins_awarded": 5 if ok else 0,
        }

    if "the less you see" in t:
        ok = ("dark" in a) or ("darkness" in a) or ("fog" in a)
        return {
            "correct": ok,
            "feedback": "darkness" if ok else "When it increases, visibility drops.",
            "coins_awarded": 5 if ok else 0,
        }

    return {
        "correct": False,
        "feedback": "No match offline. Try again!",
        "coins_awarded": 0,
    }


def today_seed() -> int:
    # Deterministic per day seed
    d = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return int(hashlib.sha256(d.encode()).hexdigest(), 16) % (2**31 - 1)


# Local puzzle pool
SEED_TEASERS = [
    "What has keys but can’t open locks?",
    "I speak without a mouth and hear without ears. What am I?",
    "The more of this there is, the less you see. What is it?",
    "What gets wetter the more it dries?",
    "What can you catch but not throw?",
    "What has hands but can’t clap?",
    "What has a neck but no head?",
    "What has to be broken before you can use it?",
    "What is full of holes but still holds water?",
    "What goes up but never comes down?",
]


def pick_five_teasers() -> List[str]:
    return random.Random(today_seed()).sample(SEED_TEASERS, 5)


# --------------------------- Supabase auth helpers ---------------------------


def get_supabase_user_from_request():
    """
    Reads Authorization: Bearer <token> from the request, asks Supabase
    /auth/v1/user who this is, and returns (user_dict, None, 200) on success
    or (None, error_message, status_code) on failure.
    """
    auth = request.headers.get("Authorization", "")
    if not auth.lower().startswith("bearer "):
        return None, "Missing or invalid Authorization header", 401

    token = auth.split(" ", 1)[1].strip()
    if not token:
        return None, "Empty bearer token", 401

    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        return None, "Supabase not configured on server", 500

    try:
        resp = requests.get(
            f"{SUPABASE_URL}/auth/v1/user",
            headers={
                "apikey": SUPABASE_SERVICE_ROLE_KEY,
                "Authorization": f"Bearer {token}",
            },
            timeout=5,
        )
    except Exception as e:
        return None, f"Error contacting Supabase: {e}", 502

    if resp.status_code != 200:
        return None, f"Supabase auth failed ({resp.status_code})", 401

    try:
        user = resp.json()
    except Exception:
        return None, "Failed to parse Supabase user JSON", 500

    return user, None, 200


# --------------------------- Routes ---------------------------


@app.get("/health")
def health():
    return jsonify(
        {
            "ok": True,
            "time": int(time.time()),
            "frontend": APP_FRONTEND_URL or None,
            "has_openai": False,
            "port": PORT,
        }
    )


@app.get("/api/ping")
def ping():
    return jsonify({"pong": True, "time": int(time.time())})


@app.get("/api/auth/me")
def api_auth_me():
    """
    Phase 2 test route:
    Frontend sends Authorization: Bearer <supabase_access_token>
    Server responds with Supabase's user object if valid.
    """
    user, err, status = get_supabase_user_from_request()
    if err:
        return jerr(err, status)
    return jsonify({"user": user})


@app.post("/api/ask")
def api_ask():
    return jsonify(error="Open Ask Nova in the app."), 410


@app.get("/api/teasers/today")
def api_teasers_today():
    return jsonify(
        {
            "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "teasers": pick_five_teasers(),
        }
    )


@app.post("/api/teasers/check")
def api_teasers_check():
    data = request.get_json(silent=True) or {}
    teaser = (data.get("teaser") or data.get("prompt") or "").strip()
    answer = (data.get("answer") or "").strip()
    if not teaser or not answer:
        return jerr("Missing 'teaser' and/or 'answer'", 400)
    return jsonify(offline_teaser_check(teaser, answer))


# --------------------------- Simple shop stubs ---------------------------

CATALOG = [
    {
        "id": "plushie_bunny",
        "name": "Nova Plushie (Bunny)",
        "desc": "Soft 8” plush. Limited run.",
        "tangible": True,
        "priceCashUSD": 24.0,
        "priceCoins": 1500,
        "tag": "plushie",
        "image": "/assets/shop/plushie_bunny_front.png",
    },
    {
        "id": "theme_cyber_cyan",
        "name": "Cyber Cyan Theme",
        "desc": "Glowing cyan UI theme.",
        "tangible": False,
        "virtualPriceCoins": 250,
        "tag": "premium",
        "image": "/assets/shop/theme_cyan.png",
    },
]


@app.get("/api/shop/list")
def api_shop_list():
    return jsonify({"catalog": CATALOG})


@app.post("/api/order")
def api_order():
    data = request.get_json(silent=True) or {}
    item_id = (data.get("item_id") or "").strip()
    payment_mode = (data.get("payment_mode") or "coins").strip()
    # In real app: validate, store, email, create Stripe session, etc.
    if not item_id:
        return jerr("Missing item_id", 400)
    if payment_mode not in ("coins", "cash"):
        return jerr("payment_mode must be 'coins' or 'cash'", 400)
    result = {"ok": True}
    if payment_mode == "cash":
        result["payment_url"] = None  # Fill in with Stripe session URL if integrated
    return jsonify(result)


# --------------------------- Achievements passthrough ---------------------------


@app.get("/api/achievements")
def get_achievements():
    """
    Simple passthrough that serves app/_data/achievements.json so the app
    can fetch live definitions from the backend instead of bundling them.
    """
    try:
        path = os.path.join("app", "_data", "achievements.json")
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return jsonify(data)
    except Exception as e:
        return jerr(str(e), 500)


# --------------------------- Main ---------------------------
if __name__ == "__main__":
    print(f"🚀 Flask listening on http://{HOST}:{PORT}")
    app.run(host=HOST, port=PORT, debug=True)
