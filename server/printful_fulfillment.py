"""Printful API v1 fulfillment for paid Nova merchandise orders.

The integration is inert unless PRINTFUL_FULFILLMENT_ENABLED is true.
Draft orders are the default (PRINTFUL_AUTO_CONFIRM off) so the first
orders can be reviewed in Printful before anything is produced.

Printful external ids are limited to 32 letters, digits, dashes, and
underscores. A Nova order UUID is 36 characters with dashes, so the
external id is the UUID hex (32 characters). That value is stable, so a
replay cannot create a second Printful order.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
from typing import Any, Callable
from urllib.parse import quote, urlsplit
from uuid import UUID

import requests


PRINTFUL_API_BASE = "https://api.printful.com"
_ATTEMPTS = 3
_BACKOFF_SECONDS = (0.4, 0.8)
_TIMEOUT_SECONDS = 4
_TRANSIENT_HTTP = {408, 409, 425, 429, 500, 502, 503, 504}
_TRUTHY = {"1", "true", "yes", "on"}
# manual is handled: a second trigger (success page, then the Stripe
# webhook) must not send another owner email. delivered is not written
# by this client, but a row already in that state is finished.
# A crash must not replace any of these. "failed" and "submitting" are
# still open, and a null status is open too.
_TERMINAL_STATUSES = {
    "draft",
    "submitted",
    "shipped",
    "delivered",
    "returned",
    "canceled",
    "refunded",
    "printful_failed",
    "manual",
}
TERMINAL_FULFILLMENT_STATUSES = _TERMINAL_STATUSES
# PostgREST filter for the crash-path update. Anything else, including a
# status that landed while this attempt was in flight, is left alone.
_NON_FINAL_STATUSES = ("submitting", "failed")
# Webhooks only move forward. manual is never overwritten. A refund or
# cancel after shipment is ignored so the tracking we stored stays.
# Repeating package_shipped on an order that is already shipped is allowed
# so a failed customer email can be retried. package_shipped does not
# replace delivered or returned.
_FORWARD_FROM = {
    "submitting": frozenset({
        "draft", "submitted", "failed", "shipped", "delivered", "returned",
        "canceled", "refunded", "printful_failed", "manual",
    }),
    "draft": frozenset({
        "submitted", "shipped", "delivered", "returned",
        "canceled", "refunded", "printful_failed", "failed",
    }),
    "submitted": frozenset({
        "shipped", "delivered", "returned",
        "canceled", "refunded", "printful_failed", "failed",
    }),
    "failed": frozenset({
        "draft", "submitted", "shipped", "delivered", "returned",
        "canceled", "refunded", "printful_failed", "manual",
    }),
    "printful_failed": frozenset({
        "draft", "submitted", "shipped", "canceled", "refunded",
    }),
    "shipped": frozenset({"delivered", "returned"}),
    "delivered": frozenset({"returned"}),
    "returned": frozenset(),
    "canceled": frozenset(),
    "refunded": frozenset(),
    "manual": frozenset(),
}
_WEBHOOK_STATUS = {
    "package_shipped": "shipped",
    "package_returned": "returned",
    "order_failed": "printful_failed",
    "order_canceled": "canceled",
    "order_refunded": "refunded",
}
_SKU_RE = re.compile(r"^[A-Za-z0-9_:-]{1,80}$")
_BEARER_RE = re.compile(r"Bearer\s+\S+", re.IGNORECASE)
_STRIPE_KEY_RE = re.compile(r"sk_(?:live|test)_[A-Za-z0-9]+")
_OPTION_FIELDS = ("size", "variant", "option")
_METADATA_OPTION_FIELDS = (
    "size",
    "variant",
    "option",
    "phoneModel",
    "phone_model",
)

# Plushies and keychains are stocked and shipped by Nova, not Printful.
_MANUAL_HINTS = ("plush", "keychain")

_US_STATE_CODES = {
    "AL": "AL", "AK": "AK", "AZ": "AZ", "AR": "AR", "CA": "CA", "CO": "CO",
    "CT": "CT", "DE": "DE", "DC": "DC", "FL": "FL", "GA": "GA", "HI": "HI",
    "ID": "ID", "IL": "IL", "IN": "IN", "IA": "IA", "KS": "KS", "KY": "KY",
    "LA": "LA", "ME": "ME", "MD": "MD", "MA": "MA", "MI": "MI", "MN": "MN",
    "MS": "MS", "MO": "MO", "MT": "MT", "NE": "NE", "NV": "NV", "NH": "NH",
    "NJ": "NJ", "NM": "NM", "NY": "NY", "NC": "NC", "ND": "ND", "OH": "OH",
    "OK": "OK", "OR": "OR", "PA": "PA", "RI": "RI", "SC": "SC", "SD": "SD",
    "TN": "TN", "TX": "TX", "UT": "UT", "VT": "VT", "VA": "VA", "WA": "WA",
    "WV": "WV", "WI": "WI", "WY": "WY", "PR": "PR", "GU": "GU", "VI": "VI",
    "AS": "AS", "MP": "MP",
    "ALABAMA": "AL", "ALASKA": "AK", "ARIZONA": "AZ", "ARKANSAS": "AR",
    "CALIFORNIA": "CA", "COLORADO": "CO", "CONNECTICUT": "CT", "DELAWARE": "DE",
    "DISTRICTOFCOLUMBIA": "DC", "FLORIDA": "FL", "GEORGIA": "GA", "HAWAII": "HI",
    "IDAHO": "ID", "ILLINOIS": "IL", "INDIANA": "IN", "IOWA": "IA",
    "KANSAS": "KS", "KENTUCKY": "KY", "LOUISIANA": "LA", "MAINE": "ME",
    "MARYLAND": "MD", "MASSACHUSETTS": "MA", "MICHIGAN": "MI", "MINNESOTA": "MN",
    "MISSISSIPPI": "MS", "MISSOURI": "MO", "MONTANA": "MT", "NEBRASKA": "NE",
    "NEVADA": "NV", "NEWHAMPSHIRE": "NH", "NEWJERSEY": "NJ", "NEWMEXICO": "NM",
    "NEWYORK": "NY", "NORTHCAROLINA": "NC", "NORTHDAKOTA": "ND", "OHIO": "OH",
    "OKLAHOMA": "OK", "OREGON": "OR", "PENNSYLVANIA": "PA", "RHODEISLAND": "RI",
    "SOUTHCAROLINA": "SC", "SOUTHDAKOTA": "SD", "TENNESSEE": "TN", "TEXAS": "TX",
    "UTAH": "UT", "VERMONT": "VT", "VIRGINIA": "VA", "WASHINGTON": "WA",
    "WESTVIRGINIA": "WV", "WISCONSIN": "WI", "WYOMING": "WY",
    "PUERTORICO": "PR",
}


class PrintfulError(Exception):
    def __init__(self, message: str):
        super().__init__(sanitize_error(message) or "printful_error")


class DuplicateOrder(PrintfulError):
    pass


class TransientPrintfulError(PrintfulError):
    pass


class WebhookRetry(Exception):
    """The Printful webhook should be retried. The Stripe webhook must not use this."""


def _sleep(seconds: float) -> None:
    import time
    time.sleep(seconds)


def env_enabled(name: str) -> bool:
    return (os.getenv(name) or "").strip().casefold() in _TRUTHY


def env_present(name: str) -> bool:
    return bool((os.getenv(name) or "").strip())


def fulfillment_enabled() -> bool:
    return env_enabled("PRINTFUL_FULFILLMENT_ENABLED")


def webhook_secret() -> str:
    return (os.getenv("PRINTFUL_WEBHOOK_SECRET") or "").strip()


def auto_confirm_enabled() -> bool:
    return env_enabled("PRINTFUL_AUTO_CONFIRM")


def configuration_status() -> dict:
    """Booleans only. Never include tokens, store secrets, or webhook secrets."""
    return {
        "enabled": fulfillment_enabled(),
        "api_key_present": env_present("PRINTFUL_API_KEY"),
        "store_id_present": env_present("PRINTFUL_STORE_ID"),
        "webhook_secret_present": env_present("PRINTFUL_WEBHOOK_SECRET"),
        "auto_confirm": auto_confirm_enabled(),
    }


def sanitize_error(value: Any) -> str:
    text = _BEARER_RE.sub("Bearer [redacted]", str(value or ""))
    text = _STRIPE_KEY_RE.sub("[redacted]", text)
    text = " ".join(text.split())
    return text[:240]


def safe_sku(value: Any) -> str:
    sku = str(value or "").strip()
    if not _SKU_RE.fullmatch(sku):
        return ""
    return sku


def external_id_for_order(order_id: str) -> str:
    parsed = UUID(str(order_id or "").strip())
    compact = parsed.hex
    if len(compact) != 32:
        raise ValueError("invalid_order_id")
    return compact


def order_id_from_external(external_id: str) -> str:
    text = str(external_id or "").strip()
    if not text:
        return ""
    try:
        return str(UUID(text))
    except ValueError:
        return ""


def as_mapping(value: Any) -> dict:
    if isinstance(value, dict):
        return value
    if isinstance(value, str) and value.strip().startswith("{"):
        try:
            import json
            parsed = json.loads(value)
        except Exception:
            return {}
        return parsed if isinstance(parsed, dict) else {}
    return {}


def order_option(order: dict) -> str:
    """Clothing size or phone model chosen for this order.

    Checkout stores the picker's choice on merch_orders.size (the
    size/variant option). Metadata is only a fallback for the same choice.
    """
    for key in _OPTION_FIELDS:
        text = " ".join(str(order.get(key) or "").split())
        if text:
            return text
    metadata = as_mapping(order.get("metadata"))
    for key in _METADATA_OPTION_FIELDS:
        text = " ".join(str(metadata.get(key) or "").split())
        if text:
            return text
    return ""


def manual_sku(order: dict) -> bool:
    sku = str(order.get("sku") or "").casefold()
    category = str(order.get("category_snapshot") or "").casefold()
    blob = f"{sku} {category}"
    return any(hint in blob for hint in _MANUAL_HINTS)


def us_state_code(value: Any) -> str:
    text = " ".join(str(value or "").split())
    if not text:
        raise ValueError("missing_state")
    compact = re.sub(r"[^A-Za-z]", "", text).upper()
    code = _US_STATE_CODES.get(compact)
    if not code:
        raise ValueError("unrecognized_state")
    return code


def _looks_like_email(value: str) -> bool:
    if " " in value or value.count("@") != 1:
        return False
    local, _, domain = value.partition("@")
    return bool(local and domain and "." in domain and len(value) <= 200)


def build_recipient(shipping: dict, email: str) -> dict:
    shipping = as_mapping(shipping)
    name = str(shipping.get("name") or "").strip()
    address1 = str(shipping.get("address1") or "").strip()
    city = str(shipping.get("city") or "").strip()
    postal = str(
        shipping.get("postalCode")
        or shipping.get("zip")
        or shipping.get("postal_code")
        or ""
    ).strip()
    country = str(shipping.get("country") or "").strip().upper()
    if not all((name, address1, city, postal)):
        raise ValueError("missing_shipping")
    if country != "US":
        raise ValueError("non_us_address")
    recipient = {
        "name": name[:100],
        "address1": address1[:150],
        "city": city[:80],
        "state_code": us_state_code(shipping.get("state")),
        "country_code": "US",
        "zip": postal[:20],
    }
    address2 = str(shipping.get("address2") or "").strip()
    if address2:
        recipient["address2"] = address2[:150]
    phone = str(shipping.get("phone") or "").strip()
    if phone:
        recipient["phone"] = phone[:40]
    email = str(email or shipping.get("email") or "").strip()
    if _looks_like_email(email):
        recipient["email"] = email
    return recipient


def _file_entries(raw: Any) -> list[dict]:
    if isinstance(raw, str):
        text = raw.strip()
        if text.startswith("{") or text.startswith("["):
            try:
                import json
                raw = json.loads(text)
            except Exception:
                raw = text
        else:
            raw = text
    if isinstance(raw, str):
        if raw.startswith("https://"):
            return [{"type": "default", "url": raw}]
        if raw.isdigit():
            return [{"type": "default", "id": int(raw)}]
        return []
    if isinstance(raw, dict):
        raw = [raw]
    if not isinstance(raw, list):
        return []
    return [entry for entry in raw if isinstance(entry, dict)]


def split_design_files(raw: Any) -> tuple[list[dict], int | None]:
    files: list[dict] = []
    template_id = None
    for entry in _file_entries(raw):
        if entry.get("product_template_id") not in (None, ""):
            try:
                template_id = int(entry["product_template_id"])
            except (TypeError, ValueError):
                continue
            continue
        file: dict[str, Any] = {}
        url = str(entry.get("url") or "").strip()
        if url.startswith("https://") and len(url) <= 500:
            file["url"] = url
        if str(entry.get("id") or "").strip().isdigit():
            file["id"] = int(entry["id"])
        if "url" not in file and "id" not in file:
            continue
        file["type"] = str(entry.get("type") or "default").strip()[:40] or "default"
        filename = str(entry.get("filename") or "").strip()
        if filename:
            file["filename"] = filename[:200]
        files.append(file)
    return files[:8], template_id


def build_line_item(order: dict, variant: dict) -> dict:
    try:
        variant_id = int(variant.get("printful_variant_id"))
    except (TypeError, ValueError):
        raise ValueError("invalid_printful_variant") from None
    if variant_id <= 0:
        raise ValueError("invalid_printful_variant")
    files, template_id = split_design_files(variant.get("printful_files"))
    if not files and not template_id:
        raise ValueError("missing_printful_files")
    title = str(
        order.get("title_snapshot") or order.get("sku") or "Nova merchandise"
    ).strip()
    item: dict[str, Any] = {
        "variant_id": variant_id,
        "quantity": 1,
        "name": (title or "Nova merchandise")[:120],
    }
    if files:
        item["files"] = files
    if template_id:
        item["product_template_id"] = template_id
    return item


def select_variant(variants: list, option: str) -> tuple[dict | None, str]:
    active = [
        row for row in (variants or [])
        if isinstance(row, dict) and row.get("active") is not False
    ]
    if not active:
        return None, "unmapped_sku"
    wanted = " ".join(str(option or "").split()).casefold()
    matches = [
        row for row in active
        if " ".join(str(row.get("option") or "").split()).casefold() == wanted
    ]
    if len(matches) == 1:
        return matches[0], ""
    if len(matches) > 1:
        return None, "ambiguous_option"
    if not wanted and len(active) == 1 and not str(active[0].get("option") or "").strip():
        return active[0], ""
    return None, "unmapped_option"


def stored_fulfillment_status(remote_status: str, *, confirm: bool) -> str:
    status = str(remote_status or "").strip().casefold()
    if status == "draft":
        return "draft"
    if status == "failed":
        return "printful_failed"
    if status in ("canceled", "cancelled"):
        return "canceled"
    if status == "fulfilled":
        return "submitted"
    if status in ("pending", "inprocess", "onhold", "partial"):
        return "submitted"
    return "submitted" if confirm else "draft"


class PrintfulClient:
    def __init__(
        self,
        api_key: str,
        store_id: str = "",
        *,
        attempts: int = _ATTEMPTS,
        timeout: float = _TIMEOUT_SECONDS,
    ):
        self.api_key = (api_key or "").strip()
        self.store_id = (store_id or "").strip()
        self.attempts = attempts
        self.timeout = timeout

    def _headers(self) -> dict:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "User-Agent": "NovaTutoring-Printful/1",
        }
        if self.store_id:
            headers["X-PF-Store-Id"] = self.store_id
        return headers

    def create_order(self, body: dict, *, confirm: bool) -> dict:
        return self._request(
            "POST",
            "/orders",
            params={"confirm": "true" if confirm else "false"},
            json_body=body,
        )

    def get_by_external_id(self, external_id: str) -> dict:
        safe = quote(str(external_id or ""), safe="")
        return self._request("GET", f"/orders/@{safe}")

    def _request(self, method: str, path: str, *, params=None, json_body=None) -> dict:
        if not self.api_key:
            raise PrintfulError("printful_not_configured")
        error: Exception | None = None
        for attempt in range(self.attempts):
            response = None
            try:
                response = requests.request(
                    method,
                    PRINTFUL_API_BASE + path,
                    headers=self._headers(),
                    params=params,
                    json=json_body,
                    timeout=self.timeout,
                )
            except (requests.Timeout, requests.ConnectionError):
                error = TransientPrintfulError("printful_unreachable")
            else:
                if _is_duplicate(response):
                    raise DuplicateOrder(
                        _error_message(response) or "duplicate_external_id"
                    )
                if response.status_code in _TRANSIENT_HTTP or response.status_code >= 500:
                    error = TransientPrintfulError(
                        f"printful_http_{response.status_code}: {_error_message(response)}"
                    )
                else:
                    return _interpret(response)
            if attempt + 1 >= self.attempts:
                break
            _sleep(_retry_delay(response, attempt))
        raise error or TransientPrintfulError("printful_unreachable")


def _error_message(response: Any) -> str:
    try:
        body = response.json()
    except Exception:
        return ""
    parts: list[str] = []
    if isinstance(body, dict):
        error = body.get("error")
        if isinstance(error, dict):
            parts.append(str(error.get("message") or ""))
            parts.append(str(error.get("reason") or ""))
        result = body.get("result")
        if isinstance(result, str):
            parts.append(result)
    return sanitize_error(" ".join(part for part in parts if part))


def _is_duplicate(response: Any) -> bool:
    if getattr(response, "status_code", 0) not in (400, 409, 422):
        return False
    text = _error_message(response).casefold()
    return "external" in text and any(
        word in text for word in ("exist", "already", "duplicate")
    )


def _interpret(response: Any) -> dict:
    message = _error_message(response)
    status = int(getattr(response, "status_code", 0) or 0)
    if status >= 400:
        raise PrintfulError(f"printful_http_{status}: {message}".strip())
    try:
        body = response.json()
    except Exception as error:
        raise PrintfulError("printful_invalid_json") from error
    if not isinstance(body, dict):
        raise PrintfulError("printful_invalid_json")
    code = body.get("code")
    if isinstance(code, int) and code >= 400:
        raise PrintfulError(f"printful_http_{code}: {message}".strip())
    result = body.get("result")
    if not isinstance(result, dict) or result.get("id") in (None, ""):
        raise PrintfulError("printful_missing_order_id")
    return result


def _retry_delay(response: Any, attempt: int) -> float:
    fallback = _BACKOFF_SECONDS[min(attempt, len(_BACKOFF_SECONDS) - 1)]
    if response is None or getattr(response, "status_code", None) != 429:
        return fallback
    headers = getattr(response, "headers", {}) or {}
    raw = headers.get("Retry-After") if hasattr(headers, "get") else None
    try:
        delay = float(str(raw or "").strip())
    except ValueError:
        return fallback
    if 0 < delay <= 2:
        return delay
    return fallback


def client_from_env() -> PrintfulClient | None:
    api_key = (os.getenv("PRINTFUL_API_KEY") or "").strip()
    if not api_key:
        return None
    return PrintfulClient(
        api_key,
        (os.getenv("PRINTFUL_STORE_ID") or "").strip(),
    )


def fulfill_paid_order(
    order: dict,
    *,
    variants: list,
    client: PrintfulClient | None,
    confirm: bool,
    update_order: Callable[[dict], None],
    notify_owner: Callable[[str, dict], None],
    customer_email: str = "",
) -> dict:
    """Create at most one Printful order. API failures are stored, not raised."""
    status = str(order.get("status") or "")
    if status not in ("paid", "fulfilled"):
        return {"skipped": True, "reason": "not_paid"}

    if order.get("printful_order_id"):
        return {"skipped": True, "reason": "already_submitted"}

    current = str(order.get("fulfillment_status") or "")
    if current in _TERMINAL_STATUSES:
        return {"skipped": True, "reason": current}

    if manual_sku(order):
        _mark_manual(
            order,
            "manual:not_print_on_demand",
            update_order=update_order,
            notify_owner=notify_owner,
        )
        return {"manual": True, "reason": "not_print_on_demand"}

    option = order_option(order)
    variant, reason = select_variant(variants, option)
    if variant is None:
        _mark_manual(
            order,
            "manual:" + reason,
            update_order=update_order,
            notify_owner=notify_owner,
        )
        return {"manual": True, "reason": reason}

    if client is None:
        _mark_failed(
            order,
            "printful_not_configured",
            update_order=update_order,
            notify_owner=notify_owner,
        )
        return {"ok": False, "reason": "printful_not_configured"}

    try:
        external_id = external_id_for_order(str(order.get("id") or ""))
        recipient = build_recipient(order.get("shipping"), customer_email)
        item = build_line_item(order, variant)
    except (ValueError, PrintfulError) as error:
        code = sanitize_error(error) or "printful_order_invalid"
        _mark_failed(
            order,
            code,
            update_order=update_order,
            notify_owner=notify_owner,
        )
        return {"ok": False, "reason": code}

    _update(
        update_order,
        {"fulfillment_status": "submitting", "fulfillment_error": None},
    )
    body = {
        "external_id": external_id,
        "shipping": "STANDARD",
        "recipient": recipient,
        "items": [item],
    }
    try:
        try:
            result = client.create_order(body, confirm=confirm)
        except DuplicateOrder:
            result = client.get_by_external_id(external_id)
    except TransientPrintfulError as error:
        _mark_failed(
            order,
            sanitize_error(error),
            update_order=update_order,
            notify_owner=notify_owner,
        )
        return {"ok": False, "reason": "transient"}
    except PrintfulError as error:
        _mark_failed(
            order,
            sanitize_error(error),
            update_order=update_order,
            notify_owner=notify_owner,
        )
        return {"ok": False, "reason": "rejected"}

    remote_status = stored_fulfillment_status(
        str(result.get("status") or ""),
        confirm=confirm,
    )
    patch = {
        "printful_order_id": str(result.get("id")),
        "fulfillment_status": remote_status,
        "fulfillment_error": None,
    }
    _update(update_order, patch)
    order.update(patch)
    if remote_status == "printful_failed":
        order["fulfillment_error"] = "printful_order_failed"
        _update(update_order, {"fulfillment_error": "printful_order_failed"})
        _notify(notify_owner, "owner_printful_failure", order)
        return {"ok": False, "reason": "printful_failed", "printful_order_id": patch["printful_order_id"]}
    return {
        "ok": True,
        "printful_order_id": patch["printful_order_id"],
        "fulfillment_status": remote_status,
    }


def _update(update_order: Callable[[dict], None], patch: dict) -> None:
    update_order(patch)


def _notify(notify_owner: Callable[[str, dict], None], kind: str, order: dict) -> None:
    try:
        notify_owner(kind, order)
    except Exception as error:
        print("[merch] printful notification warning:", type(error).__name__)


def _mark_manual(order, reason, *, update_order, notify_owner) -> None:
    patch = {"fulfillment_status": "manual", "fulfillment_error": reason}
    _update(update_order, patch)
    order.update(patch)
    _notify(notify_owner, "owner_manual_fulfillment", order)


def _mark_failed(order, reason, *, update_order, notify_owner) -> None:
    already_failed = str(order.get("fulfillment_status") or "") == "failed"
    patch = {
        "fulfillment_status": "failed",
        "fulfillment_error": sanitize_error(reason) or "printful_failed",
    }
    _update(update_order, patch)
    order.update(patch)
    if already_failed:
        return
    _notify(notify_owner, "owner_printful_failure", order)


_QUERY_SECRET_RE = re.compile(
    r"([?&](?:secret|token)=)[^&\s#]+",
    re.IGNORECASE,
)
_PATH_SECRET_RE = re.compile(
    r"(/api/merch/printful/webhook/)([^/?#\s]+)"
)
_HEX_RE = re.compile(r"^[0-9a-fA-F]+$")
_SIGNATURE_RE = re.compile(r"^[0-9a-f]{64}$")


def redact_webhook_location(location: str) -> str:
    """Strip a URL or path secret before it is written to an application log."""
    text = _QUERY_SECRET_RE.sub(r"\1[redacted]", str(location or ""))
    return _PATH_SECRET_RE.sub(r"\1[redacted]", text)


def non_final_status_filter() -> str:
    allowed = ",".join(_NON_FINAL_STATUSES)
    return f"(fulfillment_status.is.null,fulfillment_status.in.({allowed}))"


def webhook_transition_allowed(current: str, new_status: str) -> bool:
    current = str(current or "")
    new_status = str(new_status or "")
    if current == "manual" or not new_status:
        return False
    if not current:
        return True
    # Same status again is not a forward move, except a shipped replay so
    # the tracking email can be retried without rolling the status back.
    if current == new_status:
        return current == "shipped"
    return new_status in _FORWARD_FROM.get(current, frozenset())


def presented_webhook_secrets(
    headers: Any,
    *,
    query_secret: str = "",
    path_secret: str = "",
) -> list[str]:
    """Shared secrets from a header, a bearer token, ?secret=, or the path.

    Printful v1 can only set the webhook URL, so the secret has to travel
    in that URL. Header secrets stay available for callers that can set them.
    """
    found: list[str] = []

    def add(value: Any) -> None:
        text = str(value or "").strip()
        if text and text not in found and len(found) < 6 and len(text) <= 256:
            found.append(text)

    try:
        add(headers.get("X-Printful-Webhook-Secret"))
    except Exception:
        pass
    try:
        authorization = str(headers.get("Authorization") or "")
    except Exception:
        authorization = ""
    if authorization.lower().startswith("bearer "):
        add(authorization[7:])
    add(query_secret)
    add(path_secret)
    return found


def hmac_key_for_secret(secret: str) -> bytes:
    """Printful v2 returns secret_key as hex. Decode that before HMAC."""
    text = str(secret or "").strip()
    if len(text) >= 2 and len(text) % 2 == 0 and _HEX_RE.fullmatch(text):
        try:
            return bytes.fromhex(text)
        except ValueError:
            pass
    return text.encode("utf-8")


def webhook_signature_matches(raw_body: bytes, signature: str, secret: str) -> bool:
    """HMAC-SHA256 of the raw body, hex digest in x-pf-webhook-signature."""
    presented = str(signature or "").strip().lower()
    if not _SIGNATURE_RE.fullmatch(presented):
        return False
    digest = hmac.new(
        hmac_key_for_secret(secret),
        raw_body or b"",
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(digest, presented)


def header_value(headers: Any, name: str) -> str:
    try:
        return str(headers.get(name) or "").strip()
    except Exception:
        return ""


def webhook_request_authorized(
    *,
    headers: Any,
    query_secret: str,
    path_secret: str,
    raw_body: bytes,
    expected: str,
) -> bool:
    """v2 signature when Printful signed the body, otherwise a shared secret.

    A present signature is checked and a bad one is rejected. v1 deliveries
    have no signature; those still pass with ?secret=, the path segment, or
    a header. x-pf-webhook-public-key identifies the Printful configuration
    and is not itself the signing key.
    """
    signature = header_value(headers, "X-PF-Webhook-Signature")
    public_key = header_value(headers, "X-PF-Webhook-Public-Key")
    if signature or public_key:
        return webhook_signature_matches(raw_body, signature, expected)
    presented = presented_webhook_secrets(
        headers,
        query_secret=query_secret,
        path_secret=path_secret,
    )
    return webhook_secret_matches(presented, expected)


def webhook_secret_matches(presented: list[str], expected: str) -> bool:
    expected = str(expected or "").strip()
    if not expected or not presented:
        return False
    expected_hash = hashlib.sha256(expected.encode("utf-8")).digest()
    for value in presented[:6]:
        candidate = hashlib.sha256(str(value).encode("utf-8")).digest()
        if hmac.compare_digest(candidate, expected_hash):
            return True
    return False


def clean_tracking_number(value: Any) -> str:
    if value is None or isinstance(value, bool):
        return ""
    text = str(value).strip()
    if text in ("", "0", "None"):
        return ""
    if not re.fullmatch(r"[A-Za-z0-9 ._-]{4,80}", text):
        return ""
    return text


def clean_https_url(value: Any) -> str:
    text = str(value or "").strip()
    if not text or len(text) > 500:
        return ""
    parsed = urlsplit(text)
    if parsed.scheme != "https" or not parsed.hostname:
        return ""
    return text


def clean_carrier(value: Any) -> str:
    text = " ".join(str(value or "").split())
    if not text or len(text) > 40:
        return ""
    if not re.fullmatch(r"[A-Za-z0-9 ._-]+", text):
        return ""
    return text


def apply_webhook(
    payload: dict,
    *,
    find_order: Callable[[str, str], dict | None],
    update_order: Callable[[str, dict], None],
    email_tracking: Callable[[dict], None],
    email_owner: Callable[[dict], None],
) -> dict:
    event = str(payload.get("type") or "").strip()
    if event not in _WEBHOOK_STATUS:
        return {"ignored": True}

    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    remote_order = data.get("order") if isinstance(data.get("order"), dict) else {}
    shipment = data.get("shipment") if isinstance(data.get("shipment"), dict) else {}
    external_id = str(remote_order.get("external_id") or "").strip()
    printful_order_id = str(remote_order.get("id") or "").strip()
    order = find_order(external_id, printful_order_id)
    if not order or not order.get("id"):
        return {"ignored": True, "reason": "unknown_order"}

    current = str(order.get("fulfillment_status") or "")
    new_status = _WEBHOOK_STATUS[event]
    if not webhook_transition_allowed(current, new_status):
        return {"ignored": True, "reason": current or "not_forward"}

    patch: dict[str, Any] = {"fulfillment_status": new_status}
    if printful_order_id.isdigit() and not order.get("printful_order_id"):
        patch["printful_order_id"] = printful_order_id

    if event == "package_shipped":
        tracking_number = clean_tracking_number(shipment.get("tracking_number"))
        tracking_url = clean_https_url(shipment.get("tracking_url"))
        carrier = clean_carrier(shipment.get("carrier"))
        if not tracking_number and not tracking_url:
            shipments = remote_order.get("shipments")
            if isinstance(shipments, list) and shipments and isinstance(shipments[0], dict):
                tracking_number = tracking_number or clean_tracking_number(
                    shipments[0].get("tracking_number")
                )
                tracking_url = tracking_url or clean_https_url(shipments[0].get("tracking_url"))
                carrier = carrier or clean_carrier(shipments[0].get("carrier"))
        if tracking_number:
            patch["tracking_number"] = tracking_number
        if tracking_url:
            patch["tracking_url"] = tracking_url
        if carrier:
            patch["carrier"] = carrier
        patch["fulfillment_error"] = None
    elif event == "order_failed":
        reason = sanitize_error(data.get("reason") or "order_failed")
        patch["fulfillment_error"] = "printful:" + (reason or "order_failed")
    elif event == "package_returned":
        reason = sanitize_error(data.get("reason") or "")
        if reason:
            patch["fulfillment_error"] = "returned:" + reason

    order_id = str(order.get("id"))
    update_order(order_id, patch)
    merged = dict(order)
    merged.update(patch)

    if event == "package_shipped" and (
        patch.get("tracking_number") or patch.get("tracking_url")
    ):
        try:
            email_tracking(merged)
        except Exception as error:
            print("[merch] printful tracking email warning:", type(error).__name__)
            raise WebhookRetry("tracking_email") from error
    elif event == "order_failed":
        try:
            email_owner(merged)
        except Exception as error:
            print("[merch] printful owner email warning:", type(error).__name__)
            raise WebhookRetry("owner_email") from error

    return {"updated": True, "fulfillment_status": patch["fulfillment_status"]}
