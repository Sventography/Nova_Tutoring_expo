"""Night Studio B2B quote and institutional lead routes.

POST /api/b2b/quote recomputes prices from seat and print counts.
POST /api/b2b/quote-request validates the organization contact, recomputes
the quote, stores the lead, and optionally emails staff.
"""
from __future__ import annotations

import json
import os
import re
import secrets
import threading
import time
from typing import Any, Callable

import requests
from flask import jsonify, request

from b2b_pricing import QuoteError, compute_quote


MAX_BODY = 16 * 1024
RATE_LIMIT = 10
RATE_WINDOW_SECONDS = 10 * 60
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

ORGANIZATION_TYPES = {
    "school": "school",
    "district": "district",
    "university": "university",
    "school / district / university": "school",
    "tutoring_center": "tutoring_center",
    "tutoring center": "tutoring_center",
    "music_studio": "music_studio",
    "music studio": "music_studio",
    "art_studio": "art_studio",
    "art studio": "art_studio",
    "business": "business",
    "business / team": "business",
    "other": "other",
}

BILLING_METHODS = {"invoice", "ach", "po"}
BILLING_ALIASES = {
    "invoice": "invoice",
    "direct invoice": "invoice",
    "ach": "ach",
    "po": "po",
    "purchase order": "po",
    "purchase order (po)": "po",
}
REQUEST_TYPES = {"quote", "purchase"}
SHIPPING_FIELDS = ("line1", "city", "state", "zip", "country")
IP_RE = re.compile(r"^[0-9a-fA-F:.]+$")


class StorageUnavailable(RuntimeError):
    def __init__(self, message: str, *, missing_table: bool = False):
        super().__init__(message)
        self.missing_table = missing_table


class MemoryRateLimiter:
    def __init__(self, limit: int = RATE_LIMIT, window_seconds: int = RATE_WINDOW_SECONDS):
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str, now: float | None = None) -> bool:
        stamp = time.time() if now is None else now
        cutoff = stamp - self.window_seconds
        with self._lock:
            recent = [hit for hit in self._hits.get(key, []) if hit > cutoff]
            if len(recent) >= self.limit:
                self._hits[key] = recent
                return False
            recent.append(stamp)
            self._hits[key] = recent
            return True


def notify_enabled_from_env() -> bool:
    return (os.getenv("B2B_NOTIFY_ENABLED") or "").strip().lower() in ("1", "true", "yes", "on")


def _admin_notify_email() -> str:
    for key in ("B2B_NOTIFY_EMAIL", "ORDERS_TO_EMAIL", "ADMIN_EMAIL", "SHOP_OWNER_EMAIL"):
        value = (os.getenv(key) or "").strip()
        if value:
            return value.split(",")[0].split(";")[0].strip()
    return ""


def _peer_ip() -> str:
    client = getattr(request, "client", None)
    host = getattr(client, "host", None) if client is not None else None
    return str(host or request.remote_addr or "").strip()


def _valid_ip(value: str) -> bool:
    return bool(value) and len(value) <= 64 and bool(IP_RE.fullmatch(value))


def _client_ip() -> str:
    """Identify the caller without trusting a spoofable leftmost X-Forwarded-For hop.

    Proxies append the connecting address, so the rightmost hop is the one the
    nearest proxy observed. Fall back to the direct peer when the header is
    missing or unusable.
    """
    hops = [part.strip() for part in (request.headers.get("X-Forwarded-For") or "").split(",") if part.strip()]
    if hops and _valid_ip(hops[-1]):
        return hops[-1]
    peer = _peer_ip()
    return peer if _valid_ip(peer) else (peer or "unknown")


def _text(value: Any, field: str, *, minimum: int, maximum: int, required: bool) -> str | None:
    if value is None or value == "":
        if required:
            raise QuoteError("missing_field", f"{field} is required.", field=field, status=400)
        return None
    if not isinstance(value, str):
        raise QuoteError("invalid_field", f"{field} must be text.", field=field, status=400)
    cleaned = " ".join(value.split())
    if required and len(cleaned) < minimum:
        raise QuoteError("invalid_field", f"{field} is too short.", field=field, status=422)
    if len(cleaned) > maximum:
        raise QuoteError("invalid_field", f"{field} is too long.", field=field, status=422)
    if not required and cleaned and len(cleaned) < minimum:
        raise QuoteError("invalid_field", f"{field} is too short.", field=field, status=422)
    return cleaned or None


def _email(value: Any) -> str:
    email = _text(value, "contactEmail", minimum=3, maximum=254, required=True)
    if not email or not EMAIL_RE.match(email):
        raise QuoteError("invalid_email", "contactEmail must be a valid email address.", field="contactEmail", status=422)
    return email.lower()


def _choice(value: Any, field: str, allowed: set[str], aliases: dict[str, str] | None = None) -> str:
    raw = _text(value, field, minimum=1, maximum=80, required=True)
    key = (raw or "").strip().lower()
    mapped = (aliases or {}).get(key, key)
    if mapped not in allowed:
        raise QuoteError("invalid_field", f"{field} is not a supported value.", field=field, status=422)
    return mapped


def _shipping_address(value: Any, *, required: bool) -> dict[str, str] | None:
    if value is None or value == "":
        if required:
            raise QuoteError(
                "missing_field",
                "shippingAddress is required when print quantities are greater than zero.",
                field="shippingAddress",
                status=422,
            )
        return None
    if not isinstance(value, dict):
        raise QuoteError("invalid_field", "shippingAddress must be an object.", field="shippingAddress", status=400)
    address = {}
    for field in SHIPPING_FIELDS:
        address[field] = _text(value.get(field), f"shippingAddress.{field}", minimum=1, maximum=120, required=required) or ""
    line2 = _text(value.get("line2"), "shippingAddress.line2", minimum=1, maximum=120, required=False)
    if line2:
        address["line2"] = line2
    if required and any(not address[field] for field in SHIPPING_FIELDS):
        raise QuoteError(
            "missing_field",
            "shippingAddress is required when print quantities are greater than zero.",
            field="shippingAddress",
            status=422,
        )
    return address if any(address.values()) else None


def validate_quote_request(payload: dict) -> dict[str, Any]:
    honeypot = payload.get("website")
    if honeypot not in (None, ""):
        raise QuoteError("honeypot", "Request rejected.", field="website", status=400)

    consent = payload.get("consent")
    if consent is not True:
        raise QuoteError(
            "consent_required",
            "Consent is required to request institutional pricing.",
            field="consent",
            status=422,
        )

    organization_name = _text(payload.get("organizationName"), "organizationName", minimum=2, maximum=200, required=True)
    organization_type = _choice(
        payload.get("organizationType") or payload.get("role") or payload.get("type"),
        "organizationType",
        set(ORGANIZATION_TYPES.values()),
        ORGANIZATION_TYPES,
    )
    contact_name = _text(
        payload.get("contactName") or payload.get("name"),
        "contactName",
        minimum=2,
        maximum=120,
        required=True,
    )
    contact_email = _email(payload.get("contactEmail") or payload.get("email"))
    contact_phone = _text(payload.get("contactPhone"), "contactPhone", minimum=1, maximum=32, required=False)
    contact_role = _text(payload.get("contactRole"), "contactRole", minimum=1, maximum=80, required=False)
    billing_method = _choice(
        payload.get("billingMethod"),
        "billingMethod",
        BILLING_METHODS,
        BILLING_ALIASES,
    )
    po_number = _text(payload.get("poNumber"), "poNumber", minimum=1, maximum=64, required=billing_method == "po")
    notes = _text(payload.get("notes"), "notes", minimum=1, maximum=2000, required=False)
    request_type = "quote"
    if payload.get("requestType") not in (None, ""):
        request_type = _choice(payload.get("requestType"), "requestType", REQUEST_TYPES)
    src = _text(payload.get("src"), "src", minimum=1, maximum=80, required=False)

    quote = compute_quote(payload)
    print_qty = sum(line["qty"] for line in quote["line2"])
    shipping_payload = payload.get("shippingAddress")
    if shipping_payload in (None, ""):
        shipping_payload = payload.get("shipping")
    shipping = _shipping_address(shipping_payload, required=print_qty > 0)

    return {
        "organization_name": organization_name,
        "organization_type": organization_type,
        "contact_name": contact_name,
        "contact_email": contact_email,
        "contact_phone": contact_phone,
        "contact_role": contact_role,
        "billing_method": billing_method,
        "po_number": po_number,
        "notes": notes,
        "request_type": request_type,
        "src": src,
        "student_seats": quote["line1"]["seats"],
        "teacher_admin_seats": quote["teacherAdmin"]["count"],
        "print_softcover": next((line["qty"] for line in quote["line2"] if line["item"] == "softcover"), 0),
        "print_hardcover": next((line["qty"] for line in quote["line2"] if line["item"] == "hardcover"), 0),
        "print_kits": next((line["qty"] for line in quote["line2"] if line["item"] == "kits"), 0),
        "shipping_address": shipping,
        "quote": quote,
        "estimated_total_cents": quote["estimatedTotalCents"],
    }


def _table_missing(status_code: int, body: str) -> bool:
    text = (body or "").lower()
    return status_code in (404, 406) or "pgrst205" in text or "42p01" in text or "could not find the table" in text


class SupabaseQuoteStore:
    def __init__(self, supabase_url: str, service_role_key: str):
        self.base = (supabase_url or "").rstrip("/")
        self.service_key = (service_role_key or "").strip()

    def insert(self, row: dict[str, Any]) -> dict[str, Any]:
        if not (self.base and self.service_key):
            raise StorageUnavailable("Supabase server configuration is incomplete.")
        try:
            response = requests.post(
                f"{self.base}/rest/v1/b2b_quote_requests",
                headers={
                    "apikey": self.service_key,
                    "Authorization": f"Bearer {self.service_key}",
                    "Content-Type": "application/json",
                    "Prefer": "return=representation",
                },
                json=row,
                timeout=15,
            )
        except requests.RequestException as error:
            raise StorageUnavailable("Quote request storage is unavailable.") from error

        if response.status_code >= 400:
            missing = _table_missing(response.status_code, response.text)
            raise StorageUnavailable(
                "The b2b_quote_requests table is not available yet."
                if missing
                else "Quote request storage is unavailable.",
                missing_table=missing,
            )

        try:
            data = response.json()
        except ValueError as error:
            raise StorageUnavailable("Quote request storage returned invalid JSON.") from error
        if isinstance(data, list) and data and isinstance(data[0], dict):
            return data[0]
        if isinstance(data, dict):
            return data
        return row


def _read_json_body() -> dict:
    if request.content_length is not None and request.content_length > MAX_BODY:
        raise QuoteError("payload_too_large", "Request body is too large.", status=413)
    raw = request.get_data(cache=True) or b""
    if len(raw) > MAX_BODY:
        raise QuoteError("payload_too_large", "Request body is too large.", status=413)
    if not raw:
        raise QuoteError("invalid_json", "Request body must be a JSON object.", status=400)
    try:
        payload = json.loads(raw)
    except (TypeError, ValueError) as error:
        raise QuoteError("invalid_json", "Request body must be a JSON object.", status=400) from error
    if not isinstance(payload, dict):
        raise QuoteError("invalid_json", "Request body must be a JSON object.", status=400)
    return payload


def _notify_admin(mailer: Callable[[str, str, str], bool], record: dict[str, Any], request_id: str) -> None:
    to_email = _admin_notify_email()
    if not to_email:
        print("[b2b] notify enabled but no admin email is configured")
        return
    quote = record["quote"]
    body = "\n".join(
        [
            f"Request ID: {request_id}",
            f"Organization: {record['organization_name']} ({record['organization_type']})",
            f"Contact: {record['contact_name']} <{record['contact_email']}>",
            f"Billing: {record['billing_method']}",
            f"Student seats: {record['student_seats']}",
            f"Teacher/admin seats: {record['teacher_admin_seats']}",
            f"Estimated total cents: {quote['estimatedTotalCents']}",
            "Shipping: pass-through, quoted separately",
        ]
    )
    try:
        mailer(to_email, f"Night Studio B2B quote request {request_id}", body)
    except Exception as error:
        print("[b2b] admin notify failed:", error)


def register_b2b_quote_routes(
    app,
    *,
    supabase_url: str = "",
    service_role_key: str = "",
    store=None,
    mailer: Callable[[str, str, str], bool] | None = None,
    notify_enabled: bool | None = None,
    rate_limiter: MemoryRateLimiter | None = None,
):
    quote_store = store if store is not None else SupabaseQuoteStore(supabase_url, service_role_key)
    limiter = rate_limiter if rate_limiter is not None else MemoryRateLimiter()

    def send_mail(to_email: str, subject: str, body: str) -> bool:
        if mailer is not None:
            return bool(mailer(to_email, subject, body))
        from mailer import send_email

        return bool(send_email(to_email, subject, body))

    def should_notify() -> bool:
        if notify_enabled is None:
            return notify_enabled_from_env()
        return bool(notify_enabled)

    def reply(payload, code=200):
        response = jsonify(payload)
        response.headers["Cache-Control"] = "no-store"
        return response, code

    def error_response(error: QuoteError):
        return reply(error.as_dict(), error.status)

    @app.post("/api/b2b/quote")
    def b2b_quote():
        try:
            payload = _read_json_body()
            return reply(compute_quote(payload))
        except QuoteError as error:
            return error_response(error)

    @app.post("/api/b2b/quote-request")
    def b2b_quote_request():
        if not limiter.allow(_client_ip()):
            return reply({"error": "rate_limited", "message": "Too many quote requests. Try again later."}, 429)
        try:
            payload = _read_json_body()
            record = validate_quote_request(payload)
        except QuoteError as error:
            return error_response(error)

        request_id = "b2b_" + secrets.token_hex(12)
        row = {
            "request_id": request_id,
            "status": "received",
            **{key: record[key] for key in (
                "organization_name",
                "organization_type",
                "contact_name",
                "contact_email",
                "contact_phone",
                "contact_role",
                "billing_method",
                "po_number",
                "notes",
                "request_type",
                "src",
                "student_seats",
                "teacher_admin_seats",
                "print_softcover",
                "print_hardcover",
                "print_kits",
                "shipping_address",
                "quote",
                "estimated_total_cents",
            )},
        }
        try:
            quote_store.insert(row)
        except StorageUnavailable as error:
            print("[b2b] storage unavailable:", error)
            return reply(
                {
                    "error": "storage_unavailable",
                    "message": (
                        "Quote request storage is not available yet."
                        if error.missing_table
                        else "Quote request storage is unavailable."
                    ),
                },
                503,
            )
        except Exception as error:
            print("[b2b] storage failed:", error)
            return reply({"error": "storage_unavailable", "message": "Quote request storage is unavailable."}, 503)

        if should_notify():
            _notify_admin(send_mail, record, request_id)

        return reply({"requestId": request_id, "status": "received", "quote": record["quote"]}, 201)
