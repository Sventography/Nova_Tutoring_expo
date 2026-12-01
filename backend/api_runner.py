import os, importlib
from flask import Flask, request, jsonify
from flask_cors import CORS
try:
    from dotenv import load_dotenv
    load_dotenv()
except Exception:
    pass
app = Flask(__name__)
CORS(app)
_db = importlib.import_module("coins_db")
_db.init_db()
@app.route("/health", methods=["GET"])
def health():
    return jsonify({"ok": True, "openai": False})
@app.route("/ask", methods=["POST"])
def ask():
    return jsonify(error="Open Ask Nova in the app."), 410
@app.route("/stt", methods=["POST"])
def stt():
    return jsonify(error="Voice transcription is unavailable."), 410
@app.route("/coins/balance", methods=["GET"])
def coins_balance():
    user = request.args.get("user", "default").strip() or "default"
    bal = _db.get_balance(user)
    return jsonify({"user": user, "balance": bal})
@app.route("/coins/add", methods=["POST"])
def coins_add():
    data = request.get_json(silent=True) or {}
    user = (data.get("user") or "default").strip() or "default"
    amount = int(data.get("amount") or 0)
    if amount == 0:
        return jsonify({"error": "amount must be non-zero"}), 400
    bal = _db.add_coins(user, amount)
    return jsonify({"user": user, "balance": bal})
@app.route("/coins/set", methods=["POST"])
def coins_set():
    data = request.get_json(silent=True) or {}
    user = (data.get("user") or "default").strip() or "default"
    balance = int(data.get("balance") or 0)
    bal = _db.set_balance(user, balance)
    return jsonify({"user": user, "balance": bal})
@app.route("/__routes", methods=["GET"])
def list_routes():
    return jsonify(sorted([str(r) for r in app.url_map.iter_rules()]))
if __name__ == "__main__":
    host = os.getenv("FLASK_HOST", "127.0.0.1")
    port = int(os.getenv("FLASK_PORT", "5050"))
    print("Starting Nova backend…")
    print("Routes:", [str(r) for r in app.url_map.iter_rules()])
    app.run(host=host, port=port, debug=True)
