from __future__ import annotations

import os, re, json, time, sys
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv, find_dotenv
from flask import Flask, request, jsonify
from flask_cors import CORS
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from passlib.hash import bcrypt
from sqlalchemy import Column, Integer, String, DateTime, create_engine, select
from sqlalchemy.orm import declarative_base, sessionmaker

# -----------------------------------------------------------------------------
# Ensure local imports work when running "python server/app.py"
# -----------------------------------------------------------------------------
THIS_DIR = Path(__file__).resolve().parent
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

# -----------------------------------------------------------------------------
# Env
# -----------------------------------------------------------------------------
load_dotenv(THIS_DIR / ".env")
load_dotenv(find_dotenv(usecwd=True) or "")
load_dotenv()  # final fallback

# -----------------------------------------------------------------------------
# App + CORS
# -----------------------------------------------------------------------------
app = Flask(__name__)

CORS(
    app,
    resources={r"/*": {"origins": "*"}},
    supports_credentials=False,
    allow_headers=["Content-Type", "Authorization", "X-Admin-Key"],
    methods=["GET", "POST", "OPTIONS"],
)

# -----------------------------------------------------------------------------
# Blueprints
# -----------------------------------------------------------------------------
from coins_orders import coins_bp
from routes.certs_pdf import bp as certs_pdf_bp
from routes.verify import bp as verify_bp

app.register_blueprint(certs_pdf_bp)
app.register_blueprint(verify_bp)
app.register_blueprint(coins_bp)

# Stripe checkout routes (POST /checkout/start, /api/checkout/start, /payments/checkout/start)
try:
    from checkout_routes import bp as checkout_bp
    if "checkout" not in app.blueprints:
        app.register_blueprint(checkout_bp)
except Exception as e:
    print("[checkout_bp] register skip/error:", e)

# Optional admin blueprints
try:
    from admin_routes import admin_bp as _admin_bp
    if "admin_bp" not in app.blueprints:
        app.register_blueprint(_admin_bp)
except Exception as e:
    print("[admin_bp] register skip/error:", e)

try:
    from admin_debug import admin_debug as _admin_debug
    if "admin_debug" not in app.blueprints:
        app.register_blueprint(_admin_debug)
except Exception as e:
    print("[admin_debug] register skip/error:", e)

# -----------------------------------------------------------------------------
# Mailer (single source of truth)
# -----------------------------------------------------------------------------
from mailer import send_email

# -----------------------------------------------------------------------------
# DB (users)
# -----------------------------------------------------------------------------
Base = declarative_base()
DB_PATH = THIS_DIR / "nova.db"
engine = create_engine(f"sqlite:///{DB_PATH}", connect_args={"check_same_thread": False})
Session = sessionmaker(bind=engine)

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String, unique=True, nullable=False)
    name = Column(String, default="")
    password_hash = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

Base.metadata.create_all(engine)

# -----------------------------------------------------------------------------
# Auth utils
# -----------------------------------------------------------------------------
SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me")
ADMIN_KEY = os.getenv("ADMIN_KEY", "")
serializer = URLSafeTimedSerializer(SECRET_KEY)

def make_token(user_id: int) -> str:
    return serializer.dumps({"uid": user_id}, salt="access")

def verify_token(token: str, max_age: int = 60 * 60 * 24 * 7) -> int | None:
    try:
        data = serializer.loads(token, salt="access", max_age=max_age)
        return int(data.get("uid"))
    except (BadSignature, SignatureExpired):
        return None

def get_uid_from_header() -> int | None:
    auth = request.headers.get("Authorization", "")
    token = auth.replace("Bearer ", "").strip()
    if not token:
        return None
    return verify_token(token)

def valid_email(s: str) -> bool:
    return bool(re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", s or ""))

# -----------------------------------------------------------------------------
# JSON helpers + CORS helper
# -----------------------------------------------------------------------------
def ok(data=None, **kw):
    base = {"ok": True}
    if data is not None:
        base.update(data if isinstance(data, dict) else {"data": data})
    base.update(kw)
    return jsonify(base)

def bad(msg, code=400, **kw):
    base = {"ok": False, "error": msg}
    base.update(kw)
    return jsonify(base), code

# -----------------------------------------------------------------------------
# Debug: identify which app is running / which blueprints loaded
# -----------------------------------------------------------------------------
@app.get("/__which_app")
def __which_app():
    return jsonify({
        "ok": True,
        "file": __file__,
        "blueprints": sorted(list(app.blueprints.keys())),
    })

# -----------------------------------------------------------------------------
# Auth routes
# -----------------------------------------------------------------------------
@app.post("/auth/register")
def register():
    body = request.get_json(silent=True) or {}
    email = (body.get("email") or "").strip().lower()
    name = (body.get("name") or "").strip()
    pw = body.get("password") or ""
    cpw = body.get("confirm") or ""

    if not valid_email(email):
        return bad("invalid email")
    if len(pw) < 8:
        return bad("password must be at least 8 characters")
    if pw != cpw:
        return bad("passwords do not match")

    with Session() as s:
        if s.scalar(select(User).where(User.email == email)):
            return bad("email already registered")
        u = User(email=email, name=name, password_hash=bcrypt.hash(pw))
        s.add(u)
        s.commit()
        token = make_token(u.id)
        return ok({"token": token, "user": {"id": u.id, "email": u.email, "name": u.name}})

@app.post("/auth/login")
def login():
    body = request.get_json(silent=True) or {}
    email = (body.get("email") or "").strip().lower()
    pw = body.get("password") or ""

    with Session() as s:
        u = s.scalar(select(User).where(User.email == email))
        if not u or not bcrypt.verify(pw, u.password_hash):
            return bad("invalid credentials", 401)
        token = make_token(u.id)
        return ok({"token": token, "user": {"id": u.id, "email": u.email, "name": u.name}})

@app.post("/auth/request-reset")
def request_reset():
    body = request.get_json(silent=True) or {}
    email = (body.get("email") or "").strip().lower()
    if not valid_email(email):
        return bad("invalid email")

    with Session() as s:
        u = s.scalar(select(User).where(User.email == email))
        if not u:
            return ok({"sent": True})

        token = serializer.dumps({"uid": u.id}, salt="reset")
        base = os.getenv("APP_BASE_URL", "http://localhost:3000")
        link = f"{base}/reset?token={token}"

        subject = "Nova password reset"
        body_text = (
            "Hi,\n\n"
            "Use this link to reset your Nova password:\n"
            f"{link}\n\n"
            "This link expires in 1 hour."
        )

        sent = False
        try:
            sent = bool(send_email(u.email, subject, body_text))
        except Exception as e:
            print("[auth/reset] email error:", e)

        return ok({"sent": bool(sent)})

@app.post("/auth/reset")
def reset_pw():
    body = request.get_json(silent=True) or {}
    token = body.get("token") or ""
    pw = body.get("password") or ""
    cpw = body.get("confirm") or ""

    if len(pw) < 8:
        return bad("password must be at least 8 characters")
    if pw != cpw:
        return bad("passwords do not match")

    try:
        data = serializer.loads(token, salt="reset", max_age=3600)
        uid = int(data.get("uid"))
    except (BadSignature, SignatureExpired):
        return bad("invalid or expired token")

    with Session() as s:
        u = s.get(User, uid)
        if not u:
            return bad("user not found", 404)
        u.password_hash = bcrypt.hash(pw)
        s.commit()
        return ok({"reset": True})

@app.get("/auth/me")
def me():
    auth = request.headers.get("Authorization", "")
    token = auth.replace("Bearer ", "").strip()
    uid = verify_token(token)
    if not uid:
        return bad("unauthorized", 401)

    with Session() as s:
        u = s.get(User, uid)
        if not u:
            return bad("unauthorized", 401)
        return ok({"user": {"id": u.id, "email": u.email, "name": u.name}})

# -----------------------------------------------------------------------------
# Retired tutoring entrypoint
# -----------------------------------------------------------------------------
@app.post("/ask")
def ask():
    return jsonify(error="Open Ask Nova in the app."), 410

# -----------------------------------------------------------------------------
# Health
# -----------------------------------------------------------------------------
@app.get("/health")
def health():
    return ok({"status": "ok", "ts": int(time.time() * 1000)})

# -----------------------------------------------------------------------------
# Historical admin reads remain available; this service no longer accepts new orders.
# -----------------------------------------------------------------------------
STATE = {"orders": []}


@app.post("/orders/coin/start")
@app.post("/orders/coin/confirm")
@app.post("/api/order-email")
def retired_order():
    return jsonify(ok=False, error="Use the current Nova Shop for orders."), 410


# -----------------------------------------------------------------------------
# Admin routes (simple)
# -----------------------------------------------------------------------------
@app.get("/admin/orders")
def admin_orders():
    key = request.headers.get("X-Admin-Key", "")
    if not ADMIN_KEY or key != ADMIN_KEY:
        return bad("unauthorized", 401)
    return ok({"orders": STATE.get("orders", [])})

@app.get("/admin/orders/log")
def admin_orders_log():
    key = request.headers.get("X-Admin-Key", "")
    if not ADMIN_KEY or key != ADMIN_KEY:
        return bad("unauthorized", 401)

    try:
        limit = int(request.args.get("limit", "50"))
        offset = int(request.args.get("offset", "0"))
    except Exception:
        limit, offset = 50, 0

    items = []
    try:
        path = THIS_DIR / "orders.log"
        if path.exists():
            with path.open("r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        items.append(json.loads(line))
                    except Exception:
                        pass
        items.sort(key=lambda x: x.get("createdAt", 0), reverse=True)
    except Exception as e:
        return bad(f"log read error: {e}", 500)

    end = offset + limit
    return ok({"orders": items[offset:end], "total": len(items), "offset": offset, "limit": limit})

if __name__ == "__main__":
    print("DB:", DB_PATH.resolve())
    print("SECRET_KEY present:", bool(SECRET_KEY))

    host = os.getenv("FLASK_RUN_HOST", "0.0.0.0")
    port = int(os.getenv("FLASK_RUN_PORT", "8787"))

    # 0.0.0.0 so iPhone can reach it via LAN IP
    app.run(host=host, port=port, debug=True, use_reloader=False)
