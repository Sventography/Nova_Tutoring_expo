import os
from flask import Flask, jsonify, Blueprint
from flask_cors import CORS
from .webhooks import bp as webhooks_bp

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None
if load_dotenv:
    load_dotenv()

app = Flask(__name__)
CORS(app)

if webhooks_bp.name not in app.blueprints:
    app.register_blueprint(webhooks_bp)

@app.post("/payments/intent")
@app.post("/checkout/start")
@app.get("/checkout")
def retired_checkout():
    return jsonify(ok=False, error="Use the current Nova Shop for checkout."), 410


@app.get("/events/latest")
def retired_event_feed():
    return jsonify(ok=False, error="This payment event feed has been retired."), 410


diag = Blueprint("diag", __name__, url_prefix="/__diag")

@diag.get("/")
def diag_root():
    return jsonify(status="ok", service="payments"), 200

@diag.get("/health")
def diag_health():
    return jsonify(status="ok"), 200

if "diag" not in app.blueprints:
    app.register_blueprint(diag)

if __name__ == "__main__":
    port = int(os.getenv("PORT", "8787"))
    app.run(host="0.0.0.0", port=port, debug=False)
