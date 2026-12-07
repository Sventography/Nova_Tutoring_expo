"""Disposable checkout UI and startup checks for the isolated Stripe sandbox.

No routes, test accounts, or capture behavior exist unless explicitly enabled.
The normal app's collector checkout guard is unchanged.
"""
import os
import secrets
from pathlib import Path

import requests
from flask import Response, jsonify, request

STAGING_DB = "https://gouhhltupxaycuysdtrw.supabase.co"
STAGING_ORIGIN = "https://nova106-wallet-staging.onrender.com"
SANDBOX_ACCOUNT = "acct_1S4Ssh5YeINrnXvU"
TEST_EMAIL = "nova-checkout-sandbox-20261207@example.invalid"


def configure_staging_checkout(app, *, base, service_key, stripe_module, stripe_key, origin):
    mode = os.getenv("MERCH_NOTIFICATION_MODE", "email")
    if mode == "email":
        return False
    if mode != "staging_capture":
        raise RuntimeError("Unknown merchandise notification mode")
    if (base.rstrip("/") != STAGING_DB or origin.rstrip("/") != STAGING_ORIGIN
            or not stripe_key.startswith("sk_test_") or os.getenv("RESEND_API_KEY")):
        raise RuntimeError("Staging checkout requires isolated DB, origin, test key and no email credentials")
    account = stripe_module.Account.retrieve(api_key=stripe_key)
    if account.id != SANDBOX_ACCOUNT:
        raise RuntimeError("Stripe key belongs to a different sandbox")
    headers = {"apikey": service_key, "Authorization": f"Bearer {service_key}"}
    catalog = requests.get(base + "/rest/v1/merch_catalog",
                           headers=headers, params={"sku": "eq.nova-sandbox-plush", "select": "sku"}, timeout=15)
    if catalog.status_code != 200 or not catalog.json():
        raise RuntimeError("Staging order schema and sandbox catalog are required")
    password = os.getenv("MERCH_STAGING_TEST_PASSWORD", "")
    if len(password) < 32:
        raise RuntimeError("Disposable staging account password must be configured")
    # Creating a fixture with email_confirm avoids sending verification email.
    created = requests.post(base + "/auth/v1/admin/users", headers=headers, json={
        "email": TEST_EMAIL, "password": password, "email_confirm": True,
        "app_metadata": {"nova_checkout_sandbox": True},
    }, timeout=15)
    if created.status_code not in (200, 201, 422):
        raise RuntimeError("Could not initialize disposable staging user")
    if created.status_code == 422 and created.json().get("code") not in ("email_exists", "user_already_exists"):
        raise RuntimeError("Disposable user initialization rejected")
    login = requests.post(base + "/auth/v1/token?grant_type=password", headers=headers,
                          json={"email": TEST_EMAIL, "password": password}, timeout=15)
    if login.status_code != 200 or (login.json().get("user", {}).get("app_metadata") or {}).get("nova_checkout_sandbox") is not True:
        raise RuntimeError("Disposable test account credentials could not be verified")

    @app.get("/staging-checkout")
    def staging_checkout_page():
        nonce = secrets.token_urlsafe(24)
        page = Path(__file__).with_name("staging_checkout.html").read_text().replace("NONCE_VALUE", nonce)
        response = Response(page, mimetype="text/html")
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'unsafe-inline'; "
            "connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
        response.headers["Cache-Control"] = "no-store, private"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Robots-Tag"] = "noindex, nofollow"
        return response

    @app.post("/staging-checkout/session")
    def staging_checkout_session():
        # This route only accepts the disposable account, never owner credentials.
        if request.headers.get("Origin") != STAGING_ORIGIN:
            return jsonify(ok=False), 403
        body = request.get_json(silent=True) or {}
        candidate = str(body.get("password") or "")
        if not secrets.compare_digest(candidate, password):
            return jsonify(ok=False, error="Invalid disposable test password"), 401
        result = requests.post(base + "/auth/v1/token?grant_type=password", headers=headers,
                               json={"email": TEST_EMAIL, "password": candidate}, timeout=15)
        if result.status_code != 200:
            return jsonify(ok=False, error="Staging sign-in unavailable"), 503
        data = result.json()
        user = data.get("user") or {}
        if (user.get("app_metadata") or {}).get("nova_checkout_sandbox") is not True:
            return jsonify(ok=False), 403
        response = jsonify(ok=True, access_token=data["access_token"])
        response.headers["Cache-Control"] = "no-store, private"
        return response

    return True
