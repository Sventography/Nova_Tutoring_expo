import argparse
import os

from flask import Flask, request, jsonify
from flask_cors import CORS


app = Flask(__name__)
ALLOWED = {"http://localhost:8081", "http://127.0.0.1:8081"}
CORS(app, resources={r"/*": {"origins": list(ALLOWED)}}, supports_credentials=False)

@app.after_request
def add_cors(resp):
    origin = request.headers.get("Origin")
    if origin in ALLOWED:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Vary"] = "Origin"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return resp

@app.get("/health")
def health():
    return jsonify({
        "ok": True,
        "stripe_key": "present" if bool((os.getenv("STRIPE_SECRET_KEY") or "").strip()) else "missing"
    })

@app.post("/checkout/start")
@app.post("/api/checkout/start")
@app.post("/payments/checkout/start")
@app.post("/wallet/spend")
@app.post("/orders/coin/start")
@app.post("/orders/coin/confirm")
@app.post("/orders/coin/cancel")
def retired_checkout():
    return jsonify(ok=False, error="Use the current Nova Shop for checkout."), 410


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8788)))
    args = ap.parse_args()
    app.run(host="127.0.0.1", port=args.port, debug=False)
