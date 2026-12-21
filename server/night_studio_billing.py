"""Night Studio consumer plans, Stripe Checkout, entitlements, and demo usage."""
from __future__ import annotations

import hashlib
import hmac
import os
import re
from datetime import datetime, timezone
from typing import Any, Callable
from urllib.parse import urlsplit
from uuid import UUID

import requests
from flask import jsonify, request

from night_studio_plans import (
    ACTIVE_STATUSES,
    APPLE_PRODUCT_BY_PLAN,
    DEMO_LIMIT_SECONDS,
    PACK_BY_ID,
    PLAN_BY_ID,
    catalog_payload,
    higher_tier,
    tier_meets,
)

DEVICE_HASH_RE = re.compile(r"^[0-9a-f]{64}$")
DEVICE_KEY_RE = re.compile(r"^[A-Za-z0-9._:-]{16,160}$")
MAX_HEARTBEAT_SECONDS = 60
FORBIDDEN_PRICE_KEYS = frozenset({
    "amount", "amount_cents", "price", "priceId", "price_id", "unit_amount",
    "web_cents", "webCents", "iap_cents", "iapCents",
})
DEFAULT_WEB_ORIGIN = "https://nova-tutoring-expo-3.vercel.app"


def _text(value: Any) -> str:
    return str(value or "").strip()


def _uuid(value: Any) -> str | None:
    try:
        return str(UUID(_text(value)))
    except (ValueError, AttributeError, TypeError):
        return None


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _stripe_value(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    try:
        return getattr(obj, key)
    except (AttributeError, KeyError):
        return default


def _stripe_mapping(value: Any) -> dict:
    if isinstance(value, dict):
        return value
    to_dict = getattr(value, "to_dict", None)
    if callable(to_dict):
        converted = to_dict()
        return converted if isinstance(converted, dict) else {}
    try:
        return dict(value or {})
    except Exception:
        return {}


def _public_origin(raw: str) -> str:
    origin = urlsplit((raw or DEFAULT_WEB_ORIGIN).rstrip("/"))
    local_http = origin.scheme == "http" and origin.hostname in {"localhost", "127.0.0.1", "[::1]"}
    if (
        origin.username or origin.password or origin.path or origin.query or origin.fragment
        or not origin.hostname
        or (origin.scheme != "https" and not local_http)
    ):
        return DEFAULT_WEB_ORIGIN
    return f"{origin.scheme}://{origin.netloc}"


def hash_device_key(device_key: str, secret: str) -> str:
    raw = _text(device_key)
    key = _text(secret)
    if not key:
        raise RuntimeError("Night Studio demo hash secret is missing.")
    if not DEVICE_KEY_RE.fullmatch(raw):
        raise ValueError("The device key is invalid.")
    return hmac.new(key.encode("utf-8"), raw.encode("utf-8"), hashlib.sha256).hexdigest()


def _demo_payload(used: int) -> dict[str, Any]:
    used = max(0, min(DEMO_LIMIT_SECONDS, int(used)))
    remaining = DEMO_LIMIT_SECONDS - used
    return {
        "demoSecondsUsed": used,
        "remainingSeconds": remaining,
        "expired": remaining <= 0,
    }


class NightStudioStore:
    def __init__(self, supabase_url: str, service_role_key: str):
        self.base = (supabase_url or "").rstrip("/")
        self.service_key = (service_role_key or "").strip()

    @property
    def ready(self) -> bool:
        return bool(self.base and self.service_key)

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "apikey": self.service_key,
            "Authorization": f"Bearer {self.service_key}",
            "Content-Type": "application/json",
        }
        if extra:
            headers.update(extra)
        return headers

    def _url(self, table: str) -> str:
        return f"{self.base}/rest/v1/{table}"

    def get_rows(self, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        response = requests.get(
            self._url(table),
            headers=self._headers(),
            params=params,
            timeout=15,
        )
        if response.status_code != 200:
            raise RuntimeError(f"{table} lookup failed: {response.status_code}")
        data = response.json()
        return data if isinstance(data, list) else []

    def upsert(self, table: str, row: dict[str, Any], on_conflict: str) -> dict[str, Any] | None:
        response = requests.post(
            self._url(table),
            headers=self._headers({
                "Prefer": "resolution=merge-duplicates,return=representation",
            }),
            params={"on_conflict": on_conflict},
            json=row,
            timeout=15,
        )
        if response.status_code not in (200, 201):
            raise RuntimeError(f"{table} upsert failed: {response.status_code}")
        data = response.json()
        if isinstance(data, list) and data:
            return data[0]
        return data if isinstance(data, dict) else None

    def insert(self, table: str, row: dict[str, Any]) -> tuple[int, Any]:
        response = requests.post(
            self._url(table),
            headers=self._headers({"Prefer": "return=representation"}),
            json=row,
            timeout=15,
        )
        try:
            payload = response.json()
        except Exception:
            payload = None
        return response.status_code, payload

    def patch(self, table: str, params: dict[str, str], row: dict[str, Any]) -> None:
        response = requests.patch(
            self._url(table),
            headers=self._headers({"Prefer": "return=minimal"}),
            params=params,
            json=row,
            timeout=15,
        )
        if response.status_code not in (200, 204):
            raise RuntimeError(f"{table} update failed: {response.status_code}")


def register_night_studio_routes(
    app,
    *,
    supabase_url: str,
    service_role_key: str,
    stripe_module,
    stripe_secret_key: str,
    webhook_secret: str,
    extract_bearer_token: Callable[[], str | None],
    verify_access_token: Callable[[str], dict | None],
    public_origin: str = DEFAULT_WEB_ORIGIN,
    demo_hash_secret: str = "",
    store: NightStudioStore | None = None,
):
    stripe_key = (stripe_secret_key or "").strip()
    webhook_key = (webhook_secret or "").strip()
    origin = _public_origin(public_origin)
    hash_secret = (demo_hash_secret or service_role_key or "night-studio-demo").strip()
    db = store or NightStudioStore(supabase_url, service_role_key)

    if stripe_module and stripe_key:
        stripe_module.api_key = stripe_key

    def stripe_ready() -> bool:
        return bool(stripe_module and stripe_key)

    def stripe_error():
        return jsonify(
            ok=False,
            error="stripe_not_configured",
            code="stripe_not_configured",
        ), 503

    def storage_error():
        return jsonify(
            ok=False,
            error="storage_unavailable",
            code="storage_unavailable",
        ), 503

    def authenticated_user(*, required: bool = True):
        token = extract_bearer_token()
        if not token:
            if required:
                return None, (jsonify(ok=False, error="Sign in is required.", code="auth_required"), 401)
            return None, None
        try:
            user = verify_access_token(token)
        except Exception:
            return None, (jsonify(ok=False, error="Sign in is required.", code="auth_required"), 401)
        if not user or user.get("is_anonymous") is True:
            if required:
                return None, (jsonify(ok=False, error="Sign in is required.", code="auth_required"), 401)
            return None, None
        user_id = _uuid(user.get("id"))
        if not user_id:
            return None, (jsonify(ok=False, error="Sign in is required.", code="auth_required"), 401)
        return {**user, "id": user_id}, None

    def read_device_hash(body: dict[str, Any] | None = None) -> str | None:
        source = body if isinstance(body, dict) else {}
        hashed = _text(source.get("device_key_hash") or request.args.get("device_key_hash")).lower()
        if hashed:
            if not DEVICE_HASH_RE.fullmatch(hashed):
                raise ValueError("device_key_hash is invalid.")
            return hashed
        raw = _text(
            source.get("device_key")
            or source.get("install_id")
            or source.get("installId")
            or request.headers.get("X-Night-Studio-Device-Key")
            or request.args.get("device_key")
            or request.args.get("install_id")
            or request.args.get("installId")
        )
        if not raw:
            return None
        return hash_device_key(raw, hash_secret)

    def entitlement_rows(user_id: str) -> list[dict[str, Any]]:
        return db.get_rows(
            "night_studio_entitlements",
            {"user_id": f"eq.{user_id}", "select": "*"},
        )

    def active_entitlement(row: dict[str, Any] | None) -> bool:
        if not row:
            return False
        return _text(row.get("status")) in ACTIVE_STATUSES and _text(row.get("tier")) in {
            "standard", "premium", "pro",
        }

    def unify_entitlements(rows: list[dict[str, Any]]) -> dict[str, Any]:
        sources = []
        winning = {
            "tier": "none",
            "billing_period": None,
            "source": None,
            "status": "none",
            "pro_badge": False,
        }
        stripe_customer_id = None
        for row in rows:
            source = _text(row.get("source"))
            if source not in {"stripe", "apple"}:
                continue
            active = active_entitlement(row)
            sources.append({
                "source": source,
                "tier": _text(row.get("tier")) or "none",
                "billingPeriod": row.get("billing_period"),
                "status": _text(row.get("status")) or "none",
                "proBadge": bool(row.get("pro_badge")),
                "managePath": "portal" if source == "stripe" else "apple",
                "active": active,
            })
            if source == "stripe":
                stripe_customer_id = row.get("stripe_customer_id") or stripe_customer_id
            if not active:
                continue
            candidate_tier = _text(row.get("tier")) or "none"
            chosen = higher_tier(winning["tier"], candidate_tier)
            if chosen != winning["tier"] or winning["source"] is None:
                winning = {
                    "tier": candidate_tier,
                    "billing_period": row.get("billing_period"),
                    "source": source,
                    "status": _text(row.get("status")) or "none",
                    "pro_badge": bool(row.get("pro_badge")) or candidate_tier == "pro",
                }
            elif candidate_tier == winning["tier"]:
                winning["pro_badge"] = winning["pro_badge"] or bool(row.get("pro_badge")) or candidate_tier == "pro"
        return {
            "tier": winning["tier"],
            "billingPeriod": winning["billing_period"],
            "source": winning["source"],
            "status": winning["status"],
            "proBadge": bool(winning["pro_badge"]),
            "sources": sources,
            "stripeCustomerId": stripe_customer_id,
        }

    def demo_row(*, user_id: str | None = None, device_key_hash: str | None = None) -> dict[str, Any] | None:
        if user_id:
            rows = db.get_rows(
                "night_studio_demo_usage",
                {"user_id": f"eq.{user_id}", "select": "*"},
            )
            if rows:
                return rows[0]
        if device_key_hash:
            rows = db.get_rows(
                "night_studio_demo_usage",
                {"device_key_hash": f"eq.{device_key_hash}", "select": "*"},
            )
            if rows:
                return rows[0]
        return None

    def save_demo_row(*, user_id: str | None, device_key_hash: str | None, used: int) -> None:
        used = max(0, min(DEMO_LIMIT_SECONDS, int(used)))
        now = _utc_now()
        if user_id:
            existing = demo_row(user_id=user_id)
        elif device_key_hash:
            existing = demo_row(device_key_hash=device_key_hash)
        else:
            existing = None
        payload = {
            "demo_seconds_used": used,
            "updated_at": now,
        }
        if existing:
            db.patch("night_studio_demo_usage", {"id": f"eq.{existing['id']}"}, payload)
            return
        insert_row = {**payload}
        if user_id:
            insert_row["user_id"] = user_id
        if device_key_hash and not user_id:
            insert_row["device_key_hash"] = device_key_hash
        status_code, _ = db.insert("night_studio_demo_usage", insert_row)
        if status_code not in (200, 201):
            raise RuntimeError("night_studio_demo_usage insert failed")

    def write_demo(*, user_id: str | None, device_key_hash: str | None, used: int) -> int:
        used = max(0, min(DEMO_LIMIT_SECONDS, int(used)))
        if user_id:
            current = merged_demo_seconds(user_id, None)
            save_demo_row(user_id=user_id, device_key_hash=None, used=max(current, used))
        if device_key_hash:
            current = merged_demo_seconds(None, device_key_hash)
            save_demo_row(user_id=None, device_key_hash=device_key_hash, used=max(current, used))
        return used

    def merged_demo_seconds(user_id: str | None, device_key_hash: str | None) -> int:
        user_used = 0
        device_used = 0
        if user_id:
            row = demo_row(user_id=user_id)
            user_used = int((row or {}).get("demo_seconds_used") or 0)
        if device_key_hash:
            row = demo_row(device_key_hash=device_key_hash)
            device_used = int((row or {}).get("demo_seconds_used") or 0)
        return max(user_used, device_used)

    def persist_entitlement(row: dict[str, Any]) -> None:
        db.upsert("night_studio_entitlements", row, "user_id,source")

    def plan_from_metadata(metadata: dict[str, Any]) -> dict[str, Any] | None:
        plan_id = _text(metadata.get("plan_id") or metadata.get("nova_plan_id"))
        return PLAN_BY_ID.get(plan_id)

    def apply_subscription(
        *,
        user_id: str,
        plan: dict[str, Any] | None,
        status: str,
        customer_id: str | None,
        subscription_id: str | None,
        period_end: str | None,
    ) -> None:
        active = status in ACTIVE_STATUSES and plan is not None
        persist_entitlement({
            "user_id": user_id,
            "source": "stripe",
            "tier": plan["tier"] if active else "none",
            "billing_period": plan["billing_period"] if active else None,
            "status": status if status in {
                "none", "active", "trialing", "past_due", "canceled", "expired", "incomplete",
            } else ("active" if active else "canceled"),
            "pro_badge": bool(active and plan and plan["tier"] == "pro"),
            "stripe_customer_id": customer_id,
            "stripe_subscription_id": subscription_id,
            "current_period_end": period_end,
            "updated_at": _utc_now(),
        })

    def lookup_user_for_subscription(subscription: dict[str, Any], metadata: dict[str, Any]) -> str | None:
        user_id = _uuid(metadata.get("user_id") or metadata.get("nova_user_id"))
        if user_id:
            return user_id
        subscription_id = _text(subscription.get("id"))
        if subscription_id:
            rows = db.get_rows(
                "night_studio_entitlements",
                {"stripe_subscription_id": f"eq.{subscription_id}", "select": "user_id"},
            )
            if rows:
                return _uuid(rows[0].get("user_id"))
        customer_id = _text(subscription.get("customer"))
        if customer_id:
            rows = db.get_rows(
                "night_studio_entitlements",
                {"stripe_customer_id": f"eq.{customer_id}", "source": "eq.stripe", "select": "user_id"},
            )
            if rows:
                return _uuid(rows[0].get("user_id"))
        return None

    def period_end_iso(subscription: dict[str, Any]) -> str | None:
        raw = subscription.get("current_period_end")
        try:
            stamp = int(raw)
        except (TypeError, ValueError):
            return None
        if stamp <= 0:
            return None
        return datetime.fromtimestamp(stamp, tz=timezone.utc).isoformat()

    def plan_from_subscription(subscription: dict[str, Any], metadata: dict[str, Any]) -> dict[str, Any] | None:
        plan = plan_from_metadata(metadata)
        if plan:
            return plan
        items = _stripe_mapping(subscription.get("items"))
        data = items.get("data") if isinstance(items, dict) else None
        if isinstance(data, list) and data:
            price = _stripe_mapping(_stripe_value(data[0], "price"))
            price_id = _text(price.get("id"))
            for candidate in PLAN_BY_ID.values():
                env_name = f"STRIPE_NIGHT_STUDIO_{candidate['id'].upper()}_PRICE_ID"
                if price_id and price_id == _text(os.getenv(env_name)):
                    return candidate
        return None

    @app.get("/api/night-studio/plans")
    def night_studio_plans():
        response = jsonify(catalog_payload())
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.post("/api/night-studio/checkout-session")
    def night_studio_checkout_session():
        if not stripe_ready():
            return stripe_error()
        user, auth_error = authenticated_user()
        if auth_error:
            return auth_error
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify(ok=False, error="Invalid checkout details."), 400
        if FORBIDDEN_PRICE_KEYS.intersection(body):
            return jsonify(ok=False, error="Night Studio prices are controlled by the server.", code="client_price_rejected"), 400

        plan_id = _text(body.get("plan_id") or body.get("planId"))
        pack_id = _text(body.get("pack_id") or body.get("packId"))
        if bool(plan_id) == bool(pack_id):
            return jsonify(ok=False, error="Choose one Night Studio plan or add-on pack."), 400

        customer_email = _text(user.get("email"))
        if not customer_email:
            return jsonify(ok=False, error="A verified account email is required.", code="customer_email_required"), 400

        metadata = {
            "nova_night_studio": "1",
            "user_id": user["id"],
        }
        success_url = f"{origin}/night-studio/checkout/success?session_id={{CHECKOUT_SESSION_ID}}"
        cancel_url = f"{origin}/night-studio/checkout/cancel"

        try:
            if plan_id:
                plan = PLAN_BY_ID.get(plan_id)
                if not plan:
                    return jsonify(ok=False, error="Unknown Night Studio plan."), 400
                metadata.update({
                    "plan_id": plan["id"],
                    "tier": plan["tier"],
                    "billing_period": plan["billing_period"],
                    "kind": "subscription",
                })
                price_id = _text(os.getenv(f"STRIPE_NIGHT_STUDIO_{plan['id'].upper()}_PRICE_ID"))
                line_item: dict[str, Any]
                if price_id:
                    line_item = {"price": price_id, "quantity": 1}
                else:
                    line_item = {
                        "quantity": 1,
                        "price_data": {
                            "currency": "usd",
                            "unit_amount": plan["web_cents"],
                            "recurring": {"interval": plan["interval"]},
                            "product_data": {"name": f"Night Studio {plan['name']}"},
                        },
                    }
                session = stripe_module.checkout.Session.create(
                    mode="subscription",
                    client_reference_id=user["id"],
                    customer_email=customer_email,
                    success_url=success_url,
                    cancel_url=cancel_url,
                    line_items=[line_item],
                    metadata=metadata,
                    subscription_data={"metadata": metadata},
                )
            else:
                pack = PACK_BY_ID.get(pack_id)
                if not pack:
                    return jsonify(ok=False, error="Unknown Night Studio add-on pack."), 400
                if not db.ready:
                    return storage_error()
                unified = unify_entitlements(entitlement_rows(user["id"]))
                if not tier_meets(unified["tier"], pack["min_tier"]):
                    return jsonify(
                        ok=False,
                        error="This add-on pack requires an eligible Night Studio plan.",
                        code="pack_tier_required",
                    ), 403
                metadata.update({"pack_id": pack["id"], "kind": "pack"})
                price_id = _text(os.getenv(f"STRIPE_NIGHT_STUDIO_{pack['id'].upper()}_PRICE_ID"))
                if price_id:
                    line_item = {"price": price_id, "quantity": 1}
                else:
                    line_item = {
                        "quantity": 1,
                        "price_data": {
                            "currency": "usd",
                            "unit_amount": pack["web_cents"],
                            "product_data": {"name": f"Night Studio {pack['name']}"},
                        },
                    }
                session = stripe_module.checkout.Session.create(
                    mode="payment",
                    client_reference_id=user["id"],
                    customer_email=customer_email,
                    success_url=success_url,
                    cancel_url=cancel_url,
                    line_items=[line_item],
                    metadata=metadata,
                )
        except Exception:
            return jsonify(ok=False, error="Checkout is temporarily unavailable."), 503

        url = _text(_stripe_value(session, "url"))
        session_id = _text(_stripe_value(session, "id"))
        if not url or not session_id:
            return jsonify(ok=False, error="Checkout is temporarily unavailable."), 503
        return jsonify(ok=True, id=session_id, url=url)

    @app.post("/api/night-studio/portal-session")
    def night_studio_portal_session():
        if not stripe_ready():
            return stripe_error()
        user, auth_error = authenticated_user()
        if auth_error:
            return auth_error
        if not db.ready:
            return storage_error()
        try:
            rows = entitlement_rows(user["id"])
        except Exception:
            return storage_error()
        stripe_row = next((row for row in rows if row.get("source") == "stripe"), None)
        customer_id = _text((stripe_row or {}).get("stripe_customer_id"))
        if not customer_id:
            return jsonify(ok=False, error="No web subscription is available to manage.", code="portal_unavailable"), 404
        try:
            session = stripe_module.billing_portal.Session.create(
                customer=customer_id,
                return_url=f"{origin}/night-studio/pricing",
            )
        except Exception:
            return jsonify(ok=False, error="Subscription management is temporarily unavailable."), 503
        url = _text(_stripe_value(session, "url"))
        if not url:
            return jsonify(ok=False, error="Subscription management is temporarily unavailable."), 503
        return jsonify(ok=True, url=url)

    @app.get("/api/night-studio/entitlement")
    def night_studio_entitlement():
        user, auth_error = authenticated_user()
        if auth_error:
            return auth_error
        remaining = DEMO_LIMIT_SECONDS
        unified = {
            "tier": "none",
            "billingPeriod": None,
            "source": None,
            "status": "none",
            "proBadge": False,
            "sources": [],
        }
        if db.ready:
            try:
                device_hash = None
                try:
                    device_hash = read_device_hash()
                except ValueError:
                    device_hash = None
                if device_hash:
                    merged = merged_demo_seconds(user["id"], device_hash)
                    write_demo(user_id=user["id"], device_key_hash=device_hash, used=merged)
                    remaining = DEMO_LIMIT_SECONDS - merged
                else:
                    remaining = DEMO_LIMIT_SECONDS - merged_demo_seconds(user["id"], None)
                unified = unify_entitlements(entitlement_rows(user["id"]))
            except Exception:
                return storage_error()
        payload = {
            "ok": True,
            "tier": unified["tier"],
            "billingPeriod": unified["billingPeriod"],
            "source": unified["source"],
            "status": unified["status"],
            "proBadge": unified["proBadge"],
            "sources": unified["sources"],
            "remainingDemoSeconds": max(0, remaining),
            "subscribed": unified["tier"] in {"standard", "premium", "pro"},
        }
        response = jsonify(payload)
        response.headers["Cache-Control"] = "no-store"
        return response

    def demo_identity():
        user, _ = authenticated_user(required=False)
        body = request.get_json(silent=True) if request.method == "POST" else {}
        if body is None:
            body = {}
        if not isinstance(body, dict):
            raise ValueError("Invalid demo details.")
        try:
            device_hash = read_device_hash(body)
        except ValueError as error:
            raise ValueError(str(error)) from error
        user_id = user["id"] if user else None
        if not user_id and not device_hash:
            raise ValueError("A signed-in account or device key is required.")
        return user_id, device_hash, body

    @app.get("/api/night-studio/demo/status")
    def night_studio_demo_status():
        if not db.ready:
            return storage_error()
        subscribed = False
        try:
            user_id, device_hash, _ = demo_identity()
            used = merged_demo_seconds(user_id, device_hash)
            if user_id and device_hash:
                write_demo(user_id=user_id, device_key_hash=device_hash, used=used)
            if user_id:
                unified = unify_entitlements(entitlement_rows(user_id))
                subscribed = unified["tier"] in {"standard", "premium", "pro"}
        except ValueError as error:
            return jsonify(ok=False, error=str(error)), 400
        except Exception:
            return storage_error()
        return jsonify(ok=True, subscribed=subscribed, **_demo_payload(used))

    @app.post("/api/night-studio/demo/heartbeat")
    def night_studio_demo_heartbeat():
        if not db.ready:
            return storage_error()
        try:
            user_id, device_hash, body = demo_identity()
            elapsed = body.get("elapsed_seconds", body.get("elapsedSeconds", 0))
            if type(elapsed) is not int or elapsed < 0 or elapsed > MAX_HEARTBEAT_SECONDS:
                return jsonify(ok=False, error="elapsed_seconds must be an integer from 0 to 60."), 400
            used = merged_demo_seconds(user_id, device_hash)
            used = min(DEMO_LIMIT_SECONDS, used + elapsed)
            write_demo(user_id=user_id, device_key_hash=device_hash, used=used)
        except ValueError as error:
            return jsonify(ok=False, error=str(error)), 400
        except Exception:
            return storage_error()
        return jsonify(ok=True, **_demo_payload(used))

    @app.post("/api/night-studio/stripe/webhook")
    def night_studio_stripe_webhook():
        if not webhook_key or stripe_module is None:
            return jsonify(ok=False, error="stripe_not_configured", code="stripe_not_configured"), 503
        signature = request.headers.get("Stripe-Signature") or ""
        payload = request.get_data(cache=False, as_text=False)
        try:
            event = stripe_module.Webhook.construct_event(payload, signature, webhook_key)
        except Exception:
            return jsonify(ok=False, error="Invalid webhook."), 400

        event_id = _text(_stripe_value(event, "id"))
        event_type = _text(_stripe_value(event, "type"))
        expected_live = True if stripe_key.startswith(("sk_live_", "rk_live_")) else (
            False if stripe_key.startswith(("sk_test_", "rk_test_")) else None
        )
        if expected_live is not None and _stripe_value(event, "livemode") is not expected_live:
            return jsonify(ok=False, error="Stripe event mode does not match this checkout."), 400

        if not db.ready:
            return storage_error()

        try:
            status_code, _ = db.insert(
                "night_studio_stripe_webhook_events",
                {"event_id": event_id, "event_type": event_type, "processed_at": _utc_now()},
            )
            if status_code == 409:
                return jsonify(ok=True, duplicate=True)
            if status_code not in (200, 201):
                return jsonify(ok=False, error="Webhook processing failed."), 500
        except Exception:
            return jsonify(ok=False, error="Webhook processing failed."), 500

        data_object = _stripe_mapping(_stripe_value(_stripe_value(event, "data", {}), "object", {}))
        metadata = _stripe_mapping(data_object.get("metadata"))

        try:
            if event_type == "checkout.session.completed":
                if _text(metadata.get("nova_night_studio")) != "1":
                    return jsonify(ok=True, ignored=True)
                user_id = _uuid(data_object.get("client_reference_id") or metadata.get("user_id"))
                if not user_id:
                    return jsonify(ok=True, ignored=True)
                customer_id = _text(data_object.get("customer")) or None
                if _text(metadata.get("kind")) == "subscription":
                    plan = plan_from_metadata(metadata)
                    apply_subscription(
                        user_id=user_id,
                        plan=plan,
                        status="active",
                        customer_id=customer_id,
                        subscription_id=_text(data_object.get("subscription")) or None,
                        period_end=None,
                    )
            elif event_type in {
                "customer.subscription.created",
                "customer.subscription.updated",
                "customer.subscription.deleted",
            }:
                if metadata and _text(metadata.get("nova_night_studio")) not in {"", "1"}:
                    return jsonify(ok=True, ignored=True)
                user_id = lookup_user_for_subscription(data_object, metadata)
                if not user_id:
                    return jsonify(ok=True, ignored=True)
                plan = plan_from_subscription(data_object, metadata)
                status = _text(data_object.get("status")) or "canceled"
                if event_type == "customer.subscription.deleted":
                    status = "canceled"
                apply_subscription(
                    user_id=user_id,
                    plan=plan,
                    status=status,
                    customer_id=_text(data_object.get("customer")) or None,
                    subscription_id=_text(data_object.get("id")) or None,
                    period_end=period_end_iso(data_object),
                )
            elif event_type in {"invoice.paid", "invoice.payment_failed"}:
                subscription_id = _text(data_object.get("subscription"))
                if not subscription_id:
                    return jsonify(ok=True, ignored=True)
                rows = db.get_rows(
                    "night_studio_entitlements",
                    {"stripe_subscription_id": f"eq.{subscription_id}", "select": "*"},
                )
                if not rows:
                    return jsonify(ok=True, ignored=True)
                row = rows[0]
                next_status = "active" if event_type == "invoice.paid" else "past_due"
                persist_entitlement({
                    "user_id": row.get("user_id"),
                    "source": "stripe",
                    "tier": row.get("tier") or "none",
                    "billing_period": row.get("billing_period"),
                    "pro_badge": bool(row.get("pro_badge")),
                    "stripe_customer_id": row.get("stripe_customer_id"),
                    "stripe_subscription_id": row.get("stripe_subscription_id"),
                    "current_period_end": row.get("current_period_end"),
                    "status": next_status if row.get("tier") not in {None, "none"} else row.get("status"),
                    "updated_at": _utc_now(),
                })
        except Exception:
            return jsonify(ok=False, error="Webhook processing failed."), 500

        return jsonify(ok=True)

    # Apple product map is exported for entitlement unification tests and later IAP writes.
    app.night_studio_apple_products = APPLE_PRODUCT_BY_PLAN
