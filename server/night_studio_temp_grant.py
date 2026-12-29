"""Temporary Night Studio Pro grant for one verified TestFlight account.

Build 117 treats a signed-in caller as fully entitled when GET
/api/night-studio/entitlement returns JSON with status "active" and tier "pro".
Every other caller keeps the production 404, including after the grant expires.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Callable
from uuid import UUID

from flask import jsonify, request

ALLOWED_USER_ID = "9d3e176d-380c-4445-b607-eb6e8d00cbff"
GRANT_EXPIRES_AT = datetime(2027, 1, 6, 5, 0, 0, tzinfo=timezone.utc)
ENTITLEMENT_PATH = "/api/night-studio/entitlement"

# Fields Build 117 reads: status/tier unlock the studio; tier "pro" is the
# highest paid rank used for subscriptionTier and Pro coaching.
PRO_ENTITLEMENT = {
    "ok": True,
    "tier": "pro",
    "billingPeriod": None,
    "source": None,
    "status": "active",
    "proBadge": True,
    "sources": [],
    "remainingDemoSeconds": 600,
    "subscribed": True,
}


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def grant_is_active(now: datetime | None = None) -> bool:
    stamp = now or utc_now()
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=timezone.utc)
    return stamp < GRANT_EXPIRES_AT


def _normalized_user_id(value) -> str | None:
    try:
        return str(UUID(str(value or "").strip()))
    except (ValueError, AttributeError, TypeError):
        return None


def register_night_studio_temp_grant(
    app,
    *,
    extract_bearer_token: Callable[[], str | None],
    verify_access_token: Callable[[str], dict | None],
):
    # Leave the path unregistered so unmatched callers still receive Flask's
    # default HTML 404, including POST/HEAD/OPTIONS and expired grants.
    @app.before_request
    def night_studio_temp_entitlement_grant():
        if request.path != ENTITLEMENT_PATH or request.method != "GET":
            return None
        if not grant_is_active(utc_now()):
            return None
        token = extract_bearer_token()
        if not token:
            return None
        try:
            user = verify_access_token(token)
        except Exception:
            return None
        if not isinstance(user, dict) or user.get("is_anonymous") is True:
            return None
        if _normalized_user_id(user.get("id")) != ALLOWED_USER_ID:
            return None
        response = jsonify(PRO_ENTITLEMENT)
        response.headers["Cache-Control"] = "no-store"
        return response
