import os

from flask import Blueprint, jsonify, request

try:
    import stripe
except ImportError:
    stripe = None

bp = Blueprint("webhooks", __name__)


@bp.post("/stripe/webhook")
def stripe_webhook():
    secret = (os.environ.get("STRIPE_WEBHOOK_SECRET") or "").strip()
    if not secret or stripe is None:
        return jsonify(error="Webhook verification is unavailable."), 503
    signature = request.headers.get("Stripe-Signature")
    if not signature:
        return jsonify(error="Invalid webhook."), 400
    try:
        stripe.Webhook.construct_event(request.get_data(cache=False), signature, secret)
    except Exception:  # Verification/parsing errors can include the supplied payload.
        return jsonify(error="Invalid webhook."), 400
    # Formerly a diagnostic feed. Never publish payment identifiers or details.
    return jsonify(received=True)
