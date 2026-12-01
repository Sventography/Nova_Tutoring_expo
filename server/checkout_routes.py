from __future__ import annotations

import time
from flask import Blueprint, request, jsonify, make_response

bp = Blueprint("checkout", __name__)

def _cors(resp):
  resp.headers["Access-Control-Allow-Origin"] = "*"
  resp.headers["Access-Control-Allow-Methods"] = "POST, OPTIONS"
  resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
  return resp

@bp.route("/checkout/start", methods=["POST", "OPTIONS"])
@bp.route("/api/checkout/start", methods=["POST", "OPTIONS"])
@bp.route("/payments/checkout/start", methods=["POST", "OPTIONS"])
def checkout_start():
  if request.method == "OPTIONS":
    return _cors(make_response(("", 200)))

  return _cors(jsonify(ok=False, error="Use the current Nova Shop for checkout.")), 410

@bp.get("/checkout/ping")
def ping():
  return _cors(jsonify({"ok": True, "ts": int(time.time()*1000)}))
