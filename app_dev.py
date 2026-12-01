from flask import Flask, request, jsonify
from werkzeug.utils import secure_filename
from flask_cors import CORS
import os, threading

app = Flask(__name__)
CORS(app)

ALLOWED = {"png","jpg","jpeg","webp"}
MAX_MB = 5
UPLOAD_DIR = "uploads/avatars"
os.makedirs(UPLOAD_DIR, exist_ok=True)

@app.post("/upload/avatar")
def upload_avatar():
    f = request.files.get("file")
    if not f:
        return jsonify({"error":"no_file"}), 400
    ext = f.filename.rsplit(".",1)[-1].lower()
    if ext not in ALLOWED:
        return jsonify({"error":"bad_type"}), 400
    f.seek(0, os.SEEK_END)
    size = f.tell()
    f.seek(0)
    if size > MAX_MB*1024*1024:
        return jsonify({"error":"too_big"}), 400
    name = secure_filename(f.filename)
    path = os.path.join(UPLOAD_DIR, name)
    f.save(path)
    base = request.host_url.rstrip("/")
    return jsonify({"url": f"{base}/{path}"})

coins = {}
lock = threading.Lock()

@app.get("/coins/balance")
def coins_balance():
    user = request.args.get("user","default")
    with lock:
        bal = coins.get(user, 0)
    return jsonify({"user":user,"balance":bal})

@app.post("/coins/add")
def coins_add():
    data = request.get_json(silent=True) or {}
    user = data.get("user","default")
    amount = int(data.get("amount",0))
    reason = data.get("reason","")
    with lock:
        coins[user] = coins.get(user,0) + amount
        bal = coins[user]
    return jsonify({"user":user,"delta":amount,"reason":reason,"balance":bal})

@app.post("/ask")
def ask():
    return jsonify(error="Open Ask Nova in the app."), 410


@app.post("/voice/transcribe")
def voice_transcribe():
    return jsonify(error="Voice transcription is unavailable."), 410

@app.get("/health")
def health():
    return jsonify({"ok":True})

if __name__ == "__main__":
    app.run(port=5050, debug=True)
