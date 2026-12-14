from flask import Flask, jsonify, request, g, Response, send_from_directory
from flask_cors import CORS
from dotenv import load_dotenv
import os, time, datetime as dt


# ----- DB / Auth -----
# pip install sqlalchemy pyjwt
from sqlalchemy import create_engine, Column, Integer, String, DateTime
from sqlalchemy.orm import sessionmaker, declarative_base, scoped_session
from werkzeug.security import check_password_hash
from werkzeug.utils import secure_filename
import jwt
import sys
from pathlib import Path

_SERVER_DIR = Path(__file__).resolve().parent / "server"
if str(_SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVER_DIR))
from username_filter import UsernameRejected, ensure_allowed

# =========================
# Env & global setup
# =========================
load_dotenv()

JWT_SECRET = os.getenv("JWT_SECRET")
if JWT_SECRET == "change-me":
    JWT_SECRET = None
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///app.db")


engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = scoped_session(sessionmaker(bind=engine))
Base = declarative_base()

# =========================
# Models
# =========================
class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String(255), unique=True, nullable=False)
    username = Column(String(64), unique=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    coins = Column(Integer, default=0, nullable=False)
    questions_count = Column(Integer, default=0, nullable=False)
    teasers_correct = Column(Integer, default=0, nullable=False)
    avatar_url = Column(String(512), default="", nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow, nullable=False)


class Purchase(Base):
    __tablename__ = "purchases"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, nullable=False)
    item_id = Column(String(64), nullable=False)
    item_name = Column(String(255), nullable=False)
    price = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow, nullable=False)


Base.metadata.create_all(engine)

# =========================
# Helpers
# =========================
def create_token(uid: int, kind: str = "access", ttl_minutes: int = 60 * 24 * 7) -> str:
    payload = {
        "uid": uid,
        "kind": kind,
        "exp": dt.datetime.utcnow() + dt.timedelta(minutes=ttl_minutes),
        "iat": dt.datetime.utcnow(),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def verify_token(token: str, expected_kind: str = "access"):
    if not JWT_SECRET:
        return None
    try:
        data = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        if data.get("kind") != expected_kind:
            return None
        uid = data.get("uid")
        if not uid:
            return None
        db = SessionLocal()
        try:
            return db.get(User, uid)
        finally:
            db.close()
    except Exception:
        return None


def auth_required(fn):
    from functools import wraps

    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return jsonify(error="auth required"), 401
        token = auth.split(" ", 1)[1].strip()
        user = verify_token(token, "access")
        if not user:
            return jsonify(error="invalid token"), 401
        g.user = user
        return fn(*args, **kwargs)

    return wrapper


def _receipt_no(p: Purchase) -> str:
    return f"NV-{p.id:06d}-{p.created_at.strftime('%Y%m%d')}"


def _purchase_json(p: Purchase) -> dict:
    return {
        "id": p.id,
        "item_id": p.item_id,
        "item_name": p.item_name,
        "price": p.price,
        "created_at": p.created_at.isoformat() + "Z",
        "receipt_no": _receipt_no(p),
    }


# =========================
# Flask app factory
# =========================
def create_app():
    app = Flask(__name__)
    app.url_map.strict_slashes = False

    # Uploads (dev)
    UPLOAD_ROOT = os.getenv("UPLOAD_ROOT", os.path.join(os.path.dirname(__file__), "uploads"))
    AVATAR_DIR = os.path.join(UPLOAD_ROOT, "avatars")
    os.makedirs(AVATAR_DIR, exist_ok=True)
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # 5 MB
    ALLOWED_IMAGE_EXTS = {"png", "jpg", "jpeg", "gif", "webp"}

    # CORS (dev-wide permissive)
    CORS(
        app,
        resources={r"/*": {"origins": "*"}},
        supports_credentials=False,
        allow_headers="*",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    )

    @app.before_request
    def _t0():
        request._t0 = time.time()

    @app.after_request
    def _log(resp):
        try:
            dur = (time.time() - getattr(request, "_t0", time.time())) * 1000.0
            print(f"[{time.strftime('%H:%M:%S')}] {request.method} {request.path} -> {resp.status_code} ({dur:.1f}ms)")
        finally:
            resp.headers.setdefault("Access-Control-Allow-Origin", "*")
            resp.headers.setdefault("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
            resp.headers.setdefault("Access-Control-Allow-Headers", "*")
            return resp

    @app.get("/health")
    def health():
        return jsonify(ok=True, service="nova-backend"), 200

    @app.get("/uploads/<path:subpath>")
    def serve_uploads(subpath: str):
        # Dev-only static serving for uploaded files
        return send_from_directory(UPLOAD_ROOT, subpath)

    @app.route("/api/<path:_rest>", methods=["OPTIONS"])
    def preflight(_rest):
        return ("", 204)

    # ---------- Ask milestone coins ----------

    def _user_json(u: User) -> dict:
        return {
            "id": u.id,
            "email": u.email,
            "username": u.username,
            "coins": u.coins,
            "questions_count": u.questions_count,
            "teasers_correct": u.teasers_correct,
            "avatar_url": u.avatar_url or "",
            "created_at": u.created_at.isoformat() + "Z",
        }

    # ---------- AUTH ----------
    @app.post("/api/auth/register")
    @app.post("/api/auth/forgot")
    @app.post("/api/auth/reset")
    def retired_enrollment():
        return jsonify(ok=False, error="Use the current Nova account service."), 410

    @app.post("/api/auth/login")
    def login():
        if not JWT_SECRET:
            return jsonify(error="Account service unavailable."), 503
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""
        db = SessionLocal()
        try:
            u = db.query(User).filter(User.email == email).first()
            if not u or not check_password_hash(u.password_hash, password):
                return jsonify(error="invalid credentials"), 401
            token = create_token(u.id, "access")
            return jsonify(token=token, user=_user_json(u)), 200
        finally:
            db.close()

    @app.get("/api/me")
    @auth_required
    def me():
        return jsonify(user=_user_json(g.user)), 200

    @app.patch("/api/me")
    @auth_required
    def me_update():
        data = request.get_json(silent=True) or {}
        username = data.get("username")
        avatar_url = data.get("avatar_url")
        db = SessionLocal()
        try:
            u = db.get(User, g.user.id)
            if username:
                username = username.strip()
                if username and username != u.username:
                    try:
                        ensure_allowed(username)
                    except UsernameRejected as exc:
                        return jsonify(error=str(exc)), 400
                    if db.query(User).filter(User.username == username).first():
                        return jsonify(error="username taken"), 400
                    u.username = username
            if avatar_url is not None:
                u.avatar_url = str(avatar_url or "")
            db.commit()
            return jsonify(user=_user_json(u)), 200
        finally:
            db.close()

    # ---------- API Blueprint ----------
    from flask import Blueprint

    api = Blueprint("api", __name__, url_prefix="/api")

    @api.get("/ping")
    def ping():
        return jsonify(pong=True), 200

    # ----- Retired tutoring entrypoints -----
    @api.post("/ask")
    def ask():
        return jsonify(error="Open Ask Nova in the app."), 410

    # ----- Brain Teasers grader -----
    @api.post("/teasers/check")
    def teaser_check():
        return jsonify(error="Use Brainteasers in the app."), 410

    # ----- Avatar upload (multipart form-data) -----
    @api.post("/upload/avatar")
    @auth_required
    def upload_avatar():
        if "file" not in request.files:
            return jsonify(error="missing file"), 400
        file = request.files["file"]
        if not file or file.filename == "":
            return jsonify(error="empty filename"), 400
        ext = (file.filename.rsplit(".", 1)[-1] or "").lower()
        if ext not in {"png", "jpg", "jpeg", "gif", "webp"}:
            return jsonify(error="unsupported type"), 400

        fname = secure_filename(f"u{g.user.id}_{int(time.time())}.{ext}")
        save_path = os.path.join(AVATAR_DIR, fname)
        file.save(save_path)

        # Persist on user
        db = SessionLocal()
        try:
            u = db.get(User, g.user.id)
            u.avatar_url = f"/uploads/avatars/{fname}"
            db.commit()
            base = request.host_url.rstrip("/")
            return jsonify(
                ok=True,
                url=f"{base}{u.avatar_url}",
                user=_user_json(u),
            ), 200
        finally:
            db.close()

    @api.get("/shop/list")
    @api.post("/shop/purchase")
    def retired_shop():
        return jsonify(ok=False, error="Use the current Nova Shop."), 410

    @api.get("/shop/purchases")
    @auth_required
    def shop_purchases():
        db = SessionLocal()
        try:
            rows = db.query(Purchase).filter(Purchase.user_id == g.user.id).order_by(Purchase.created_at.desc()).all()
            return jsonify(purchases=[_purchase_json(p) for p in rows]), 200
        finally:
            db.close()

    @api.get("/shop/receipt/<int:pid>")
    @auth_required
    def shop_receipt(pid: int):
        db = SessionLocal()
        try:
            p = db.get(Purchase, pid)
            if not p or p.user_id != g.user.id:
                return jsonify(error="not found"), 404
            user = db.get(User, g.user.id)
            return jsonify(
                receipt={
                    **_purchase_json(p),
                    "user": {"id": user.id, "email": user.email, "username": user.username},
                }
            ), 200
        finally:
            db.close()

    @api.get("/shop/receipt/<int:pid>/download")
    @auth_required
    def shop_receipt_download(pid: int):
        db = SessionLocal()
        try:
            p = db.get(Purchase, pid)
            if not p or p.user_id != g.user.id:
                return jsonify(error="not found"), 404
            user = db.get(User, g.user.id)
            rn = _receipt_no(p)
            lines = [
                f"Nova Tutoring — Receipt {rn}",
                "-" * 40,
                f"Date:      {p.created_at.isoformat()}Z",
                f"User:      {user.username} <{user.email}> (id {user.id})",
                f"Item:      {p.item_name} ({p.item_id})",
                f"Price:     {p.price} coins",
                "",
                "Thank you for your purchase!",
            ]
            txt = "\n".join(lines)
            headers = {
                "Content-Disposition": f'attachment; filename="receipt_{rn}.txt"',
                "Cache-Control": "no-store",
            }
            return Response(txt, mimetype="text/plain", headers=headers)
        finally:
            db.close()

    # register blueprint
    app.register_blueprint(api)
    return app


# =========================
# Entrypoint
# =========================
app = create_app()

if __name__ == "__main__":
    # Bind to all interfaces so iOS/Android on LAN can reach it
    app.run(host="0.0.0.0", port=5055, debug=True)

