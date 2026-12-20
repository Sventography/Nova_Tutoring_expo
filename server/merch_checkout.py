from __future__ import annotations

import hashlib
import hmac
import html
import json
import secrets
import time
from typing import Any, Callable
from urllib.parse import quote, urlsplit
from uuid import UUID

import requests
from flask import Response, jsonify, request

import merch_catalog
import merch_variants
import merch_readiness
import printful_fulfillment
from phone_models import is_phone_model



FLAT_SHIPPING_CENTS = 695
ALLOWED_SHIPPING_COUNTRIES = ("US",)
MERCH_POLICY_VERSION = "3B1.5"
PHONE_CASE_SKU = "phone_case"


def merch_option_line(sku: str, option: str | None) -> str | None:
    """Label the stored size/variant option for emails."""
    value = str(option or "").strip()
    if not value:
        return None
    if str(sku or "").strip() == PHONE_CASE_SKU:
        return f"Phone model: {value}"
    return f"Size: {value}"


def merch_line_description(option: str | None, reward_points: int = 0) -> str:
    """Stripe line-item description, including a phone model or clothing size."""
    parts = ["Nova physical merchandise"]
    value = str(option or "").strip()
    if value:
        parts.append(value)
    if reward_points > 0:
        parts.append(f"{reward_points} earned Nova Rewards applied")
    return " · ".join(parts)


_CONFIG = {
    "registered": False,
    "stripe": False,
    "webhook_secret": False,
    "supabase": False,
    "notifications": False,
    "checkout_enabled": False,
    "checkout_requested": False,
    "public_origin": False,
}


def merch_checkout_configuration_status() -> dict:
    return dict(_CONFIG)


def register_merch_checkout_routes(
    app,
    *,
    supabase_url: str,
    service_role_key: str,
    stripe_module,
    stripe_secret_key: str,
    webhook_secret: str,
    resend_api_key: str,
    resend_from_email: str,
    shop_owner_email: str,
    checkout_enabled: bool = False,
    public_origin: str = "https://nove-tutoring-backend.onrender.com",
    extract_bearer_token: Callable[[], str | None],
    verify_access_token: Callable[[str], dict | None],
):
    """
    Register Nova's hardened physical-merch checkout routes.

    Security boundary:
      * client never sends a dollar amount;
      * client never selects another user id;
      * server asks Supabase RPC for the authoritative order total;
      * Stripe amount must exactly match the stored server total at finalize;
      * Nova Rewards are captured only after verified payment.
    """

    base = (supabase_url or "").rstrip("/")
    service_key = (service_role_key or "").strip()
    stripe_key = (stripe_secret_key or "").strip()
    webhook_key = (webhook_secret or "").strip()
    resend_key = (resend_api_key or "").strip()
    resend_from = (resend_from_email or "").strip()
    owner_email = (shop_owner_email or "").strip()

    origin = urlsplit(public_origin.rstrip("/"))
    checkout_requested = bool(checkout_enabled)
    public_origin_valid = bool(
        origin.scheme == "https" and origin.hostname and not origin.username
        and not origin.password and not origin.path and not origin.query and not origin.fragment
    )
    checkout_enabled = checkout_requested and public_origin_valid

    _CONFIG.update(
        registered=True,
        stripe=bool(stripe_module and stripe_key),
        webhook_secret=bool(webhook_key),
        supabase=bool(base and service_key),
        notifications=bool(
            resend_key and resend_from and owner_email
        ),
        checkout_enabled=bool(checkout_enabled),
        checkout_requested=checkout_requested,
        public_origin=public_origin_valid,
    )

    if stripe_module and stripe_key:
        stripe_module.api_key = stripe_key

    def _rpc(name: str, payload: dict | None = None):
        if not (base and service_key):
            raise RuntimeError("Supabase server configuration is incomplete.")

        response = requests.post(
            f"{base}/rest/v1/rpc/{name}",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
            },
            json=payload or {},
            timeout=15,
        )

        if response.status_code >= 400:
            raise RuntimeError(
                f"Supabase RPC {name} failed: "
                f"HTTP {response.status_code}"
            )

        if not response.text.strip():
            return None

        try:
            return response.json()
        except Exception as error:
            raise RuntimeError(
                f"Supabase RPC {name} returned invalid JSON."
            ) from error

    def _rest_get(table: str, params: dict):
        response = requests.get(
            f"{base}/rest/v1/{table}",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
            },
            params=params,
            timeout=15,
        )

        if response.status_code >= 400:
            raise RuntimeError(
                f"Supabase read {table} failed: "
                f"HTTP {response.status_code}"
            )

        data = response.json()
        return data if isinstance(data, list) else []

    def _rest_patch(table: str, params: dict, payload: dict):
        response = requests.patch(
            f"{base}/rest/v1/{table}",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
                "Prefer": "return=minimal",
            },
            params=params,
            json=payload,
            timeout=15,
        )

        if response.status_code not in (200, 204):
            raise RuntimeError(
                f"Supabase update {table} failed: "
                f"HTTP {response.status_code}"
            )

    def _one_rpc_row(data: Any) -> dict:
        if isinstance(data, list) and data and isinstance(data[0], dict):
            return data[0]
        if isinstance(data, dict):
            return data
        raise RuntimeError("Expected one row from merchandise RPC.")

    def _get_order(order_id: str) -> dict | None:
        rows = _rest_get(
            "merch_orders",
            {
                "id": f"eq.{order_id}",
                "select": (
                    "id,user_id,sku,title_snapshot,category_snapshot,"
                    "unit_price_cents,quantity,merchandise_subtotal_cents,"
                    "reward_points_reserved,reward_discount_cents,"
                    "merchandise_cash_due_cents,shipping_amount_cents,"
                    "tax_amount_cents,payment_total_cents,currency,size,shipping,"
                    "status,payment_provider,payment_reference,metadata,"
                    "created_at,paid_at"
                ),
                "limit": 1,
            },
        )
        return rows[0] if rows else None

    def _authenticated_user():
        token = extract_bearer_token()

        if not token:
            return None, (
                jsonify(
                    ok=False,
                    code="AUTH_REQUIRED",
                    error="A signed-in Nova account is required for physical checkout.",
                ),
                401,
            )

        try:
            user = verify_access_token(token)
        except Exception as error:
            print("[merch] auth verification error:", type(error).__name__)
            return None, (
                jsonify(
                    ok=False,
                    code="AUTH_UNAVAILABLE",
                    error="Nova could not verify the signed-in account.",
                ),
                503,
            )

        user_id = str((user or {}).get("id") or "").strip()
        if not user_id or user.get("is_anonymous"):
            return None, (
                jsonify(
                    ok=False,
                    code="AUTH_REQUIRED",
                    error="The signed-in Nova account could not be verified.",
                ),
                401,
            )

        return user, None

    def _normalize_shipping(value: Any) -> dict:
        raw = value if isinstance(value, dict) else {}

        def pick(*keys):
            for key in keys:
                value = raw.get(key)
                if value is not None and str(value).strip():
                    return str(value).strip()
            return ""

        shipping = {
            "name": pick("name", "fullName", "recipient"),
            "address1": pick("address1", "line1", "addressLine1"),
            "address2": pick("address2", "line2", "addressLine2"),
            "city": pick("city"),
            "state": pick("state", "region"),
            "postalCode": pick("postalCode", "zip", "zipCode"),
            "country": pick("country") or "US",
        }

        required = ("name", "address1", "city", "state", "postalCode", "country")
        missing = [key for key in required if not shipping.get(key)]
        if missing:
            raise ValueError(
                "Missing shipping fields: " + ", ".join(missing)
            )

        shipping["country"] = str(shipping["country"]).upper()
        if shipping["country"] not in ALLOWED_SHIPPING_COUNTRIES:
            raise ValueError(
                "Nova merchandise currently ships only within the United States."
            )

        return shipping

    def _cancel_token_hash(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def _cancel_order(order_id: str, reason: str) -> bool:
        data = _rpc(
            "nova_cancel_merch_checkout_order",
            {
                "p_order_id": order_id,
                "p_reason": reason,
            },
        )

        if isinstance(data, bool):
            return data
        if isinstance(data, list) and data:
            return bool(data[0])
        return bool(data)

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
        # StripeObject in current stripe-python is deliberately not iterable.
        # dict(value) silently fell back to {}, so valid merch webhooks were
        # acknowledged as unrelated sessions and orders never became paid.
        to_dict = getattr(value, "to_dict", None)
        if callable(to_dict):
            converted = to_dict()
            return converted if isinstance(converted, dict) else {}
        try:
            return dict(value or {})
        except Exception:
            return {}

    def _expire_checkout(order_id: str, session_id: str, reason: str) -> bool:
        """Release points only after this exact session can no longer accept payment."""
        if not (stripe_module and stripe_key and session_id):
            return False
        try:
            expired = stripe_module.checkout.Session.expire(session_id)
            metadata = _stripe_mapping(_stripe_value(expired, "metadata"))
            if (_stripe_value(expired, "id") != session_id or metadata.get("nova_merch_order_id") != order_id
                    or _stripe_value(expired, "status") != "expired"
                    or _stripe_value(expired, "payment_status") != "unpaid"):
                return False
            return _cancel_order(order_id, reason)
        except Exception as error:
            # If another tab paid or expired this session, leave reconciliation
            # to its signed event. A timeout cannot prove a successful expiry.
            print("[merch] session cancellation unconfirmed:", type(error).__name__)
            return False

    def _cancel_pending(order: dict, reason: str) -> bool:
        if order.get("status") in ("paid", "fulfilled") or order.get("paid_at"):
            return False
        return _expire_checkout(order["id"], order.get("payment_reference"), reason)

    def _stripe_shipping_snapshot(session: Any) -> dict:
        # Basil (2025-03-31+) moved shipping_details under
        # collected_information. Keep a legacy fallback for older Session
        # objects returned by an older account API version.
        collected = _stripe_mapping(
            _stripe_value(session, "collected_information", {})
        )
        details = _stripe_mapping(
            collected.get("shipping_details")
            or _stripe_value(session, "shipping_details", {})
        )
        address = _stripe_mapping(details.get("address"))
        customer = _stripe_mapping(
            _stripe_value(session, "customer_details", {})
        )

        snapshot = {
            "name": str(details.get("name") or "").strip(),
            "phone": str(
                details.get("phone")
                or customer.get("phone")
                or ""
            ).strip(),
            "email": str(customer.get("email") or "").strip(),
            "address1": str(address.get("line1") or "").strip(),
            "address2": str(address.get("line2") or "").strip(),
            "city": str(address.get("city") or "").strip(),
            "state": str(address.get("state") or "").strip(),
            "postalCode": str(
                address.get("postal_code") or ""
            ).strip(),
            "country": str(
                address.get("country") or ""
            ).upper().strip(),
            "source": "stripe_checkout",
        }

        required = (
            "name",
            "address1",
            "city",
            "state",
            "postalCode",
            "country",
        )

        missing = [
            key for key in required
            if not snapshot.get(key)
        ]

        if missing:
            raise RuntimeError(
                "Paid Stripe session is missing shipping fields: "
                + ", ".join(missing)
            )

        if snapshot["country"] not in ALLOWED_SHIPPING_COUNTRIES:
            raise RuntimeError(
                "Paid Stripe session has a non-US shipping address."
            )

        return snapshot

    def _lookup_auth_email(user_id: str) -> str:
        if not (base and service_key and user_id):
            return ""
        try:
            response = requests.get(
                f"{base}/auth/v1/admin/users/{user_id}",
                headers={
                    "apikey": service_key,
                    "Authorization": f"Bearer {service_key}",
                },
                timeout=15,
            )
            if response.status_code != 200:
                return ""
            data = response.json()
            return (
                str(data.get("email") or "").strip()
                if isinstance(data, dict)
                else ""
            )
        except Exception as error:
            print("[merch-email] auth lookup warning:", type(error).__name__)
            return ""

    def _money(cents: Any, currency: str) -> str:
        value = int(cents or 0)
        code = str(currency or "usd").upper()
        if code == "USD":
            return f"${value / 100:.2f}"
        return f"{value / 100:.2f} {code}"

    def _notification_payload(
        *,
        kind: str,
        order: dict,
        recipient: str,
    ) -> dict:
        shipping = (
            order.get("shipping")
            if isinstance(order.get("shipping"), dict)
            else {}
        )
        title = str(
            order.get("title_snapshot")
            or order.get("sku")
            or "Nova merchandise"
        ).strip()
        order_id = str(order.get("id") or "").strip()
        sku = str(order.get("sku") or "").strip()
        size = str(order.get("size") or "").strip()
        currency = str(order.get("currency") or "usd").lower()
        name = str(shipping.get("name") or "Nova learner").strip()
        phone = str(shipping.get("phone") or "").strip()
        email_address = str(shipping.get("email") or "").strip()

        address = [
            name,
            str(shipping.get("address1") or "").strip(),
            str(shipping.get("address2") or "").strip(),
            " ".join(
                x for x in (
                    str(shipping.get("city") or "").strip(),
                    str(shipping.get("state") or "").strip(),
                    str(shipping.get("postalCode") or "").strip(),
                ) if x
            ),
            str(shipping.get("country") or "").strip(),
        ]
        address_text = "\n".join(x for x in address if x)

        subtotal = _money(
            order.get("merchandise_subtotal_cents"), currency
        )
        discount = _money(
            order.get("reward_discount_cents"), currency
        )
        cash_due = _money(
            order.get("merchandise_cash_due_cents"), currency
        )
        shipping_amount = _money(
            order.get("shipping_amount_cents"), currency
        )
        tax_amount = _money(
            order.get("tax_amount_cents"), currency
        )
        total = _money(
            order.get("payment_total_cents"), currency
        )
        rewards = int(order.get("reward_points_reserved") or 0)
        stripe_ref = str(
            order.get("payment_reference") or ""
        ).strip()

        common = [
            f"Order ID: {order_id}",
            f"Item: {title}",
            f"SKU: {sku}",
        ]
        variant = merch_variants.VARIANTS.get(sku)
        if variant:
            label = "Color" if variant.sizes else "Design"
            common.append(f"{label}: {variant.label}")
        option_line = merch_option_line(sku, size)
        if option_line:
            common.append(option_line)

        common.extend([
            "",
            f"Merchandise subtotal: {subtotal}",
            f"Nova Rewards used: {rewards}",
            f"Nova Rewards discount: -{discount}",
            f"Merchandise cash due: {cash_due}",
            f"Shipping: {shipping_amount}",
            f"Tax: {tax_amount}",
            f"Total paid: {total}",
            "",
            "Ship to:",
            address_text,
        ])

        if kind == "customer_confirmation":
            subject = f"Nova Tutoring order confirmed — {title}"
            lines = [
                f"Hi {name},",
                "",
                "Your Nova Tutoring merchandise payment is confirmed.",
                "",
                *common,
                "",
                (
                    "Nova Rewards discount merchandise only. "
                    "Shipping and tax are paid separately in cash."
                ),
                "",
                "Thank you for supporting Nova Tutoring.",
            ]
        elif kind == "owner_fulfillment":
            subject = (
                "PAID Nova merchandise order — "
                f"{title} — {order_id[:8]}"
            )
            lines = [
                (
                    "A Nova merchandise order has been PAID "
                    "and is ready for fulfillment."
                ),
                "",
                *common,
                "",
                f"Customer email: {email_address or '(not available)'}",
                f"Customer phone: {phone or '(not available)'}",
                f"Stripe reference: {stripe_ref}",
                "",
                (
                    "Do not mark fulfilled until the physical order "
                    "is actually shipped/handled."
                ),
            ]
        elif kind == "owner_manual_fulfillment":
            subject = (
                "MANUAL Nova merchandise order — "
                f"{title} — {order_id[:8]}"
            )
            reason = str(
                order.get("fulfillment_error") or "manual"
            ).strip()
            lines = [
                (
                    "This paid Nova merchandise order was NOT sent "
                    "to Printful. Fulfill it manually."
                ),
                "",
                *common,
                "",
                f"Reason: {reason}",
                f"Customer email: {email_address or '(not available)'}",
                f"Customer phone: {phone or '(not available)'}",
                f"Stripe reference: {stripe_ref}",
            ]
        elif kind == "owner_printful_failure":
            subject = (
                "Printful fulfillment failed — "
                f"{title} — {order_id[:8]}"
            )
            reason = str(
                order.get("fulfillment_error") or "unknown"
            ).strip()
            lines = [
                (
                    "Nova could not complete Printful fulfillment "
                    "for this paid order. The Stripe payment is still confirmed."
                ),
                "",
                f"Order ID: {order_id}",
                f"Item: {title}",
                f"SKU: {sku}",
            ]
            if size:
                lines.append(f"Option: {size}")
            lines.extend([
                "",
                f"Printful error: {reason}",
                f"Stripe reference: {stripe_ref}",
            ])
        elif kind == "customer_tracking":
            carrier = str(order.get("carrier") or "").strip()
            tracking_number = str(
                order.get("tracking_number") or ""
            ).strip()
            tracking_url = str(order.get("tracking_url") or "").strip()
            subject = f"Your Nova Tutoring order has shipped — {title}"
            lines = [
                f"Hi {name},",
                "",
                "Your Nova Tutoring merchandise order has shipped.",
                "",
                f"Order ID: {order_id}",
                f"Item: {title}",
            ]
            if size:
                lines.append(f"Option: {size}")
            if carrier:
                lines.append(f"Carrier: {carrier}")
            if tracking_number:
                lines.append(f"Tracking number: {tracking_number}")
            if tracking_url.startswith("https://"):
                lines.append(f"Tracking link: {tracking_url}")
            lines.extend([
                "",
                "Thank you for supporting Nova Tutoring.",
            ])
        else:
            raise RuntimeError("Unknown merchandise notification kind.")

        body_text = "\n".join(lines)
        body_html = (
            "<!doctype html><html><body>"
            "<pre style=\"font-family:Arial,sans-serif;"
            "white-space:pre-wrap;line-height:1.5\">"
            + html.escape(body_text)
            + "</pre></body></html>"
        )

        return {
            "from": resend_from,
            "to": [recipient],
            "subject": subject,
            "text": body_text,
            "html": body_html,
        }

    def _send_notification(
        *,
        kind: str,
        order: dict,
        recipient: str,
    ) -> dict:
        order_id = str(order.get("id") or "").strip()
        recipient = str(recipient or "").strip()
        if not order_id or not recipient:
            raise RuntimeError(
                "Merchandise notification is missing order/recipient."
            )
        if not (resend_key and resend_from):
            raise RuntimeError(
                "Resend merchandise notifications are not configured."
            )

        idempotency_key = (
            f"nova-merch/{kind}/{order_id}"
        )
        proposed_payload = _notification_payload(
            kind=kind,
            order=order,
            recipient=recipient,
        )

        claim = _one_rpc_row(
            _rpc(
                "nova_claim_merch_notification",
                {
                    "p_order_id": order_id,
                    "p_kind": kind,
                    "p_recipient": recipient,
                    "p_idempotency_key": idempotency_key,
                    "p_payload": proposed_payload,
                    "p_lease_seconds": 300,
                },
            )
        )

        status = str(
            claim.get("notification_status") or ""
        ).strip()

        if not bool(claim.get("claimed")):
            if status == "sent":
                return {"status": "sent", "sent": True}
            raise RuntimeError(
                f"Notification {kind} is already being delivered; "
                "Stripe should retry."
            )

        frozen_payload = claim.get("payload")
        frozen_key = str(
            claim.get("idempotency_key") or ""
        ).strip()

        if not isinstance(frozen_payload, dict) or not frozen_key:
            _rpc(
                "nova_fail_merch_notification",
                {
                    "p_order_id": order_id,
                    "p_kind": kind,
                    "p_error": "Frozen notification payload/key invalid.",
                },
            )
            raise RuntimeError(
                "Frozen merchandise notification payload/key is invalid."
            )

        try:
            response = requests.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {resend_key}",
                    "Content-Type": "application/json",
                    "Idempotency-Key": frozen_key,
                },
                json=frozen_payload,
                timeout=15,
            )
            if response.status_code >= 400:
                raise RuntimeError(
                    f"Resend HTTP {response.status_code}"
                )

            provider_id = ""
            try:
                response_data = response.json()
                if isinstance(response_data, dict):
                    provider_id = str(
                        response_data.get("id") or ""
                    ).strip()
            except Exception:
                pass

            completed = _rpc(
                "nova_complete_merch_notification",
                {
                    "p_order_id": order_id,
                    "p_kind": kind,
                    "p_provider_message_id": provider_id or None,
                },
            )
            if completed is False:
                raise RuntimeError(
                    "Could not mark merchandise notification sent."
                )

            return {"status": "sent", "sent": True}

        except Exception as error:
            try:
                _rpc(
                    "nova_fail_merch_notification",
                    {
                        "p_order_id": order_id,
                        "p_kind": kind,
                        "p_error": "Fulfillment notification failed (" + type(error).__name__ + ")",
                    },
                )
            except Exception as mark_error:
                print(
                    "[merch-email] failure-state warning:",
                    type(mark_error).__name__,
                )
            raise

    def _deliver_paid_order_notifications(
        order_id: str,
    ) -> dict:
        if not (
            resend_key
            and resend_from
            and owner_email
        ):
            raise RuntimeError(
                "Paid merchandise notifications are not configured."
            )

        order = _get_order(order_id)
        if not order:
            raise RuntimeError("Paid merchandise order was not found.")
        if str(order.get("status") or "") not in (
            "paid",
            "fulfilled",
        ):
            raise RuntimeError(
                "Merchandise notification requires a paid order."
            )

        shipping = (
            order.get("shipping")
            if isinstance(order.get("shipping"), dict)
            else {}
        )
        customer_email = str(
            shipping.get("email") or ""
        ).strip()
        if not customer_email:
            customer_email = _lookup_auth_email(
                str(order.get("user_id") or "").strip()
            )
        if not customer_email:
            raise RuntimeError(
                "Paid merchandise order has no trusted customer email."
            )

        owner_result = _send_notification(
            kind="owner_fulfillment",
            order=order,
            recipient=owner_email,
        )
        customer_result = _send_notification(
            kind="customer_confirmation",
            order=order,
            recipient=customer_email,
        )
        return {
            "owner": owner_result,
            "customer": customer_result,
        }

    fulfillment_columns = (
        "id,user_id,sku,title_snapshot,category_snapshot,"
        "currency,size,shipping,status,payment_reference,metadata,"
        "printful_order_id,fulfillment_status,tracking_number,"
        "tracking_url,carrier,fulfillment_error"
    )

    def _get_fulfillment_order(order_id: str) -> dict | None:
        parsed = str(UUID(str(order_id)))
        rows = _rest_get(
            "merch_orders",
            {
                "id": f"eq.{parsed}",
                "select": fulfillment_columns,
                "limit": 1,
            },
        )
        return rows[0] if rows else None

    def _get_printful_variants(sku: str) -> list:
        safe = printful_fulfillment.safe_sku(sku)
        if not safe:
            return []
        rows = _rest_get(
            "merch_printful_variants",
            {
                "sku": f"eq.{safe}",
                "active": "eq.true",
                "select": (
                    "sku,option,printful_variant_id,"
                    "printful_files,active"
                ),
                "limit": 51,
            },
        )
        # A truncated result may hide a second matching option. The largest
        # supported SKU has 41 options.
        return rows if len(rows) <= 50 else []

    def _customer_email_for(order: dict) -> str:
        shipping = (
            order.get("shipping")
            if isinstance(order.get("shipping"), dict)
            else {}
        )
        email = str(shipping.get("email") or "").strip()
        if email:
            return email
        return _lookup_auth_email(
            str(order.get("user_id") or "").strip()
        )

    def _notify_printful_owner(kind: str, order: dict) -> None:
        if not owner_email:
            return
        _send_notification(
            kind=kind,
            order=order,
            recipient=owner_email,
        )

    def _attempt_printful_fulfillment(order_id: str) -> None:
        # Printful must never change the Stripe webhook status code.
        if not printful_fulfillment.fulfillment_enabled():
            return
        try:
            order = _get_fulfillment_order(order_id)
            if not order:
                print("[merch] printful skipped: order unavailable")
                return
            variants: list = []
            if not printful_fulfillment.manual_sku(order):
                variants = _get_printful_variants(
                    str(order.get("sku") or "")
                )
            printful_fulfillment.fulfill_paid_order(
                order,
                variants=variants,
                client=printful_fulfillment.client_from_env(),
                confirm=printful_fulfillment.auto_confirm_enabled(),
                update_order=lambda patch: _rest_patch(
                    "merch_orders",
                    {"id": f"eq.{order['id']}"},
                    patch,
                ),
                notify_owner=_notify_printful_owner,
                customer_email=_customer_email_for(order),
            )
        except Exception as error:
            print(
                "[merch] printful fulfillment warning:",
                type(error).__name__,
            )
            try:
                parsed = str(UUID(str(order_id)))
            except ValueError:
                return
            try:
                _rest_patch(
                    "merch_orders",
                    {"id": f"eq.{parsed}"},
                    {
                        "fulfillment_status": "failed",
                        "fulfillment_error": "fulfillment_unavailable",
                    },
                )
            except Exception as patch_error:
                print(
                    "[merch] printful status warning:",
                    type(patch_error).__name__,
                )
            try:
                _notify_printful_owner(
                    "owner_printful_failure",
                    {
                        "id": parsed,
                        "sku": "",
                        "fulfillment_error": "fulfillment_unavailable",
                    },
                )
            except Exception as mail_error:
                print(
                    "[merch] printful notification warning:",
                    type(mail_error).__name__,
                )

    def _finalize_session(session: Any):
        metadata = _stripe_mapping(_stripe_value(session, "metadata", {}))

        order_id = str(
            metadata.get("nova_merch_order_id") or ""
        ).strip()

        if not order_id:
            raise RuntimeError(
                "Stripe session is missing Nova merch order metadata."
            )

        session_id = str(
            _stripe_value(session, "id", "") or ""
        ).strip()

        amount_subtotal = _stripe_value(
            session,
            "amount_subtotal",
            None,
        )
        amount_total = _stripe_value(
            session,
            "amount_total",
            None,
        )

        currency = str(
            _stripe_value(session, "currency", "") or ""
        ).lower().strip()

        payment_status = str(
            _stripe_value(
                session,
                "payment_status",
                "",
            ) or ""
        ).lower().strip()

        if payment_status != "paid":
            return {
                "finalized": False,
                "order_id": order_id,
                "payment_status": payment_status,
            }

        if (
            not isinstance(amount_subtotal, int)
            or amount_subtotal < 0
        ):
            raise RuntimeError(
                "Stripe session has no valid merchandise subtotal."
            )

        if (
            not isinstance(amount_total, int)
            or amount_total < 0
        ):
            raise RuntimeError(
                "Stripe session has no valid paid amount."
            )

        order = _get_order(order_id)

        if not order:
            raise RuntimeError(
                "Stripe session references an unknown Nova order."
            )

        if not session_id or session_id != order.get("payment_reference") or currency != order.get("currency"):
            raise RuntimeError("Stripe session does not match the order reference or currency.")
        saved = order.get("metadata") or {}
        if saved.get("nova_fulfillment") and (
            metadata.get("nova_sku") != order.get("sku") or metadata.get("nova_size") != order.get("size")
        ):
            raise RuntimeError("Stripe selection changed after reservation.")

        # Two designs can cost exactly the same. Check the identity before
        # updating shipping details or taking any fulfillment action.
        merch_variants.verify_payment_selection(order, metadata)

        expected_cash_due = int(
            order.get("merchandise_cash_due_cents") or 0
        )

        expected_shipping = int(
            order.get("shipping_amount_cents") or 0
        )

        if expected_shipping != FLAT_SHIPPING_CENTS:
            raise RuntimeError(
                "Nova order does not contain the expected "
                "flat shipping amount."
            )

        total_details = _stripe_mapping(
            _stripe_value(
                session,
                "total_details",
                {},
            )
        )

        amount_shipping = total_details.get(
            "amount_shipping"
        )
        amount_tax = total_details.get(
            "amount_tax"
        )
        amount_discount = total_details.get(
            "amount_discount"
        )

        if amount_subtotal != expected_cash_due:
            raise RuntimeError(
                "Stripe merchandise subtotal does not match "
                "Nova's server quote."
            )

        if amount_shipping != expected_shipping:
            raise RuntimeError(
                "Stripe shipping amount does not match "
                "Nova's server shipping."
            )

        if amount_discount not in (0, None):
            raise RuntimeError(
                "Unexpected Stripe discount on Nova checkout."
            )

        if (
            not isinstance(amount_tax, int)
            or amount_tax < 0
        ):
            raise RuntimeError(
                "Stripe session has no valid automatic-tax amount."
            )

        automatic_tax = _stripe_mapping(
            _stripe_value(
                session,
                "automatic_tax",
                {},
            )
        )

        if automatic_tax.get("enabled") is not True:
            raise RuntimeError(
                "Stripe automatic tax was not enabled."
            )

        if automatic_tax.get("status") != "complete":
            raise RuntimeError(
                "Stripe automatic tax is not complete."
            )

        expected_total = (
            expected_cash_due
            + expected_shipping
            + amount_tax
        )

        if amount_total != expected_total:
            raise RuntimeError(
                "Stripe paid total does not equal "
                "merchandise + shipping + tax."
            )

        stripe_shipping = _stripe_shipping_snapshot(
            session
        )

        _rest_patch(
            "merch_orders",
            {"id": f"eq.{order_id}"},
            {"shipping": stripe_shipping},
        )

        result = _one_rpc_row(
            _rpc(
                "nova_finalize_merch_payment",
                {
                    "p_order_id": order_id,
                    "p_payment_reference": session_id,
                    "p_paid_amount_cents": amount_total,
                    "p_currency": currency,
                    "p_payment_provider": "stripe",
                },
            )
        )

        if result.get("order_status") not in ("paid", "fulfilled"):
            raise RuntimeError("The server has not confirmed payment.")
        _attempt_printful_fulfillment(order_id)

        return {
            "finalized": bool(result.get("finalized")),
            "order_id": order_id,
            "reward_points_debited": int(
                result.get("reward_points_debited") or 0
            ),
            "wallet_balance": int(
                result.get("wallet_balance") or 0
            ),
            "order_status": result.get("order_status"),
            "payment_status": payment_status,
            "shipping_amount_cents": expected_shipping,
            "tax_amount_cents": amount_tax,
            "payment_total_cents": amount_total,
        }

    def _variant_available(variant: merch_variants.Variant, size: str | None) -> bool:
        if not variant.requires_mapping:
            return True
        try:
            # The same database predicate runs at order insertion. A missing
            # migration or inactive SKU is unavailable even if checkout is on.
            return _rpc("nova_merch_variant_available", {
                "p_sku": variant.sku, "p_size": size,
            }) is True
        except Exception as error:
            print("[merch] variant readiness failed:", type(error).__name__)
            return False

    def _verified_selection(item: merch_readiness.Option) -> dict | None:
        """Preview and checkout both require a current, exact route to fulfillment."""
        try:
            if item.variant and not _variant_available(item.variant, item.size):
                return None
            rows = _rest_get("merch_catalog", {
                "sku": f"eq.{item.sku}", "active": "eq.true", "currency": "eq.usd",
                "select": ("sku,active,category,currency,unit_price_cents,metadata,requires_size,"
                           "reward_eligible,reward_points_per_cent,max_reward_discount_bps,min_cash_cents"),
                "limit": 2,
            })
            merch_readiness.validate_catalog(item, rows)
            if item.manual:
                return {"nova_fulfillment": "manual"}
            config = printful_fulfillment.configuration_status()
            if not all(config.get(key) is True for key in ("enabled", "api_key_present", "webhook_secret_present")):
                return None
            return {
                "nova_fulfillment": "printful",
                **merch_readiness.validate_mapping(item, _get_printful_variants(item.sku)),
            }
        except (ValueError, TypeError, OSError, KeyError, RuntimeError, requests.RequestException):
            return None

    @app.get("/api/merch/config")
    def merch_config():
        configured = merch_checkout_configuration_status()
        extra = {}
        if "sku" in request.args:
            sku = merch_catalog.normalize_sku(request.args.get("sku"))
            size = (request.args.get("size") or "").strip() or None
            try:
                item = merch_readiness.resolve(sku, size)
                available = checkout_enabled and all(configured.values()) and _verified_selection(item) is not None
                extra.update(variant_available=available, unit_price_cents=item.cents if available else None)
            except (ValueError, merch_catalog.MerchNotPurchasable, OSError, RuntimeError):
                extra.update(variant_available=False, unit_price_cents=None)
        response = jsonify(
            ok=True,
            configured=configured,
            rewards_to_cent=2,
            max_discount_percent=25,
            flat_shipping_cents=FLAT_SHIPPING_CENTS,
            automatic_tax=True,
            allowed_shipping_countries=list(
                ALLOWED_SHIPPING_COUNTRIES
            ),
            app_checkout_enabled=bool(checkout_enabled),
            printful_fulfillment=(
                printful_fulfillment.configuration_status()
            ),
            **extra,
        )
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.post("/api/merch/checkout/start")
    def merch_checkout_start():
        if not checkout_enabled:
            return jsonify(
                ok=False,
                code="MERCH_CHECKOUT_DISABLED",
                error="Nova merchandise checkout is not enabled yet.",
            ), 503

        if not (
            webhook_key
            and resend_key
            and resend_from
            and owner_email
        ):
            return jsonify(
                ok=False,
                code="MERCH_FULFILLMENT_NOT_CONFIGURED",
                error=(
                    "Physical checkout is temporarily unavailable "
                    "while order notifications are configured."
                ),
            ), 503

        user, auth_error = _authenticated_user()
        if auth_error:
            return auth_error

        customer_email = str(
            (user or {}).get("email") or ""
        ).strip()
        if not customer_email:
            return jsonify(
                ok=False,
                code="CUSTOMER_EMAIL_REQUIRED",
                error=(
                    "A verified account email is required "
                    "for physical merchandise orders."
                ),
            ), 400

        if not (stripe_module and stripe_key):
            return jsonify(
                ok=False,
                code="STRIPE_NOT_CONFIGURED",
                error="Physical checkout is temporarily unavailable.",
            ), 503

        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify(ok=False, error="Invalid checkout details."), 400

        forbidden_price_keys = {
            "amount",
            "amount_cents",
            "price",
            "priceId",
            "price_id",
            "unit_amount",
            "unitPrice",
            "shipping_amount",
            "shippingAmount",
            "shipping_cents",
            "shippingCents",
            "tax_amount",
            "taxAmount",
            "tax_cents",
            "taxCents",
            "total",
            "total_cents",
            "totalCents",
        }
        supplied_forbidden = sorted(
            key for key in forbidden_price_keys if key in body
        )
        if supplied_forbidden:
            return jsonify(
                ok=False,
                code="CLIENT_PRICE_REJECTED",
                error="Physical merchandise prices are controlled by Nova's server.",
                rejected_fields=supplied_forbidden,
            ), 400

        try:
            if set(body) - {"sku", "size", "shipping", "requestedRewardPoints", "requested_reward_points"}:
                raise ValueError("Unexpected merchandise fields")
            sku = merch_catalog.canonical_sku(body.get("sku"))
            if sku == PHONE_CASE_SKU and (not isinstance(body.get("size"), str) or not is_phone_model(body["size"])):
                return jsonify(ok=False, code="PHONE_MODEL_REQUIRED",
                               error="Choose a supported phone model before checkout."), 400
            item = merch_readiness.resolve(body.get("sku"), body.get("size"))
            sku, size, variant = item.sku, item.size, item.variant
            selection_fields = item.fields()
        except (OSError, RuntimeError):
            return jsonify(ok=False, code="MERCH_VARIANT_UNAVAILABLE",
                           error="This merchandise option is currently unavailable."), 409
        except merch_catalog.MerchNotPurchasable:
            return jsonify(ok=False, code="MERCH_NOT_PURCHASABLE", error="This item is not for sale."), 400
        except ValueError:
            return jsonify(ok=False, code="MERCH_VARIANT_INVALID",
                           error="Choose a valid merchandise option and size."), 400

        requested_rewards = body.get("requestedRewardPoints", body.get("requested_reward_points", 0))
        if (type(requested_rewards) is not int or requested_rewards < 0
                or ("requestedRewardPoints" in body and "requested_reward_points" in body)):
            return jsonify(ok=False, error="Choose a valid nonnegative Rewards amount."), 400

        try:
            shipping = _normalize_shipping(body.get("shipping"))
        except ValueError as error:
            return jsonify(ok=False, error=str(error)), 400

        user_id = str(user.get("id"))

        fulfillment = _verified_selection(item)
        if fulfillment is None:
            return jsonify(
                ok=False,
                code="MERCH_VARIANT_UNAVAILABLE",
                error="This merchandise option is currently unavailable.",
            ), 409

        # Opportunistic cleanup; failure must not block a valid new checkout.
        try:
            _rpc("nova_expire_stale_merch_orders", {})
        except Exception as error:
            print("[merch] stale-order cleanup warning:", type(error).__name__)

        cancel_token = secrets.token_urlsafe(32)
        cancel_hash = _cancel_token_hash(cancel_token)

        try:
            order_row = _one_rpc_row(
                _rpc(
                    "nova_create_merch_checkout_order",
                    {
                        "p_user_id": user_id,
                        "p_sku": sku,
                        "p_requested_reward_points": requested_rewards,
                        "p_size": size,
                        "p_shipping": shipping,
                        "p_metadata": {
                            "cancelTokenHash": cancel_hash,
                            "createdBy": "api/merch/checkout/start",
                            **selection_fields,
                            **fulfillment,
                        },
                    },
                )
            )
        except Exception as error:
            print("[merch] create order failed:", type(error).__name__)
            return jsonify(
                ok=False,
                code="MERCH_ORDER_REJECTED",
                error=(
                    "Nova could not create this merchandise order. "
                    "Please check the item, size, and Rewards amount."
                ),
            ), 400

        order_id = str(order_row.get("order_id") or "")
        title = str(order_row.get("title") or sku)
        cash_due = order_row.get("merchandise_cash_due_cents")
        reward_points = order_row.get("reward_points_reserved")
        discount_cents = order_row.get("reward_discount_cents")
        currency = order_row.get("currency")
        if type(cash_due) is int and type(discount_cents) is int and cash_due + discount_cents != item.cents:
            if order_id:
                try:
                    _cancel_order(order_id, "catalog_price_mismatch")
                except Exception:
                    pass
            return jsonify(ok=False, code="CATALOG_PRICE_MISMATCH",
                           error="Nova could not price this item from its catalog."), 400
        try:
            order_snapshot = _get_order(order_id) if order_id else None
        except (ValueError, RuntimeError, requests.RequestException):
            order_snapshot = None
        saved = order_snapshot or {}
        metadata = saved.get("metadata") or {}
        shipping_cents = saved.get("shipping_amount_cents")
        option = size or ""
        # Compare the RPC receipt, durable reservation, and exact advertised
        # selection for every item, including older base and phone SKUs.
        if (
            not order_id or saved.get("id") != order_id or saved.get("user_id") != user_id
            or currency != "usd" or saved.get("currency") != currency
            or saved.get("size") != size or saved.get("sku") != sku or order_row.get("sku") != sku
            or not isinstance(metadata, dict)
            or any(metadata.get(k) != v for k, v in {**selection_fields, **fulfillment}.items())
            or (variant and not merch_variants.matches_order(variant, size, saved))
            or any(type(v) is not int for v in (cash_due, discount_cents, reward_points, shipping_cents))
            or cash_due <= 0 or discount_cents < 0 or not 0 <= reward_points <= requested_rewards
            or reward_points != 2 * discount_cents or cash_due < item.min_cash
            or saved.get("quantity") != 1 or saved.get("status") != "reserved"
            or order_row.get("merchandise_subtotal_cents") != item.cents
            or saved.get("unit_price_cents") != item.cents
            or saved.get("merchandise_subtotal_cents") != item.cents
            or saved.get("merchandise_cash_due_cents") != cash_due
            or saved.get("reward_discount_cents") != discount_cents
            or saved.get("reward_points_reserved") != reward_points
            or shipping_cents != FLAT_SHIPPING_CENTS
        ):
            if order_id:
                try:
                    _cancel_order(
                        order_id,
                        "invalid_server_quote_or_shipping",
                    )
                except Exception:
                    pass
            return jsonify(
                ok=False,
                code="INVALID_SERVER_QUOTE",
                error="Nova could not create a valid merchandise checkout.",
            ), 500

        # Both the Checkout line item and the payment visible in Stripe's
        # dashboard identify the selection, independent of discount amount.
        stripe_variant = {}
        if variant:
            title = variant.title
            if size:
                title += f" · {size}"
            stripe_variant["payment_intent_data"] = {
                "metadata": {"nova_merch_order_id": order_id, **selection_fields},
                "description": title,
            }
        root = origin.geturl()
        success_url = (
            f"{root}/checkout/merch/success"
            "?session_id={CHECKOUT_SESSION_ID}"
        )
        cancel_url = (
            f"{root}/checkout/merch/cancel"
            f"?order_id={quote(order_id)}"
            f"&token={quote(cancel_token)}"
        )

        try:
            session = stripe_module.checkout.Session.create(
                mode="payment",
                payment_method_types=["card"],
                customer_email=customer_email,
                line_items=[
                    {
                        "price_data": {
                            "currency": currency,
                            "unit_amount": cash_due,
                            "product_data": {
                                "name": title,
                                "description": merch_line_description(
                                    None if variant else option, reward_points
                                ),
                                **({"metadata": selection_fields} if variant else {}),
                                "tax_code": "txcd_99999999",
                            },
                            "tax_behavior": "exclusive",
                        },
                        "quantity": 1,
                    }
                ],
                automatic_tax={
                    "enabled": True,
                },
                shipping_address_collection={
                    "allowed_countries": list(
                        ALLOWED_SHIPPING_COUNTRIES
                    ),
                },
                shipping_options=[
                    {
                        "shipping_rate_data": {
                            "type": "fixed_amount",
                            "fixed_amount": {
                                "amount": shipping_cents,
                                "currency": currency,
                            },
                            "display_name": (
                                "Nova flat shipping"
                            ),
                            "tax_behavior": "exclusive",
                            "tax_code": "txcd_92010001",
                        },
                    }
                ],
                phone_number_collection={
                    "enabled": True,
                },
                success_url=success_url,
                cancel_url=cancel_url,
                expires_at=int(time.time()) + (35 * 60),
                client_reference_id=order_id,
                **stripe_variant,
                metadata={
                    "nova_merch_order_id": order_id,
                    **(selection_fields or {"nova_sku": sku}),
                    "nova_reward_points_reserved": str(reward_points),
                    "nova_reward_discount_cents": str(discount_cents),
                    "nova_cash_due_cents": str(cash_due),
                    "nova_shipping_cents": str(
                        shipping_cents
                    ),
                    "nova_tax_provider": (
                        "stripe_automatic_tax"
                    ),
                    "nova_policy_version": (
                        MERCH_POLICY_VERSION
                    ),
                },
            )
        except Exception as error:
            print("[merch] Stripe session creation failed:", type(error).__name__)
            try:
                _cancel_order(order_id, "stripe_session_create_failed")
            except Exception as cancel_error:
                print("[merch] failed to release failed session:", type(cancel_error).__name__)

            return jsonify(
                ok=False,
                code="STRIPE_SESSION_FAILED",
                error="Nova could not start the secure payment session.",
            ), 502

        try:
            binding = _rpc(
                "nova_mark_merch_order_payment_pending",
                {
                    "p_order_id": order_id,
                    "p_payment_reference": session.id,
                    "p_payment_provider": "stripe",
                },
            )
            if binding is False:
                raise RuntimeError("Order rejected the Stripe session.")
            bound = _get_order(order_id)
            if (not bound or bound.get("payment_reference") != session.id
                    or bound.get("id") != order_id or bound.get("user_id") != user_id):
                raise RuntimeError("Order could not confirm its Stripe session.")
        except Exception as error:
            print("[merch] could not bind Stripe session:", type(error).__name__)
            _expire_checkout(order_id, _stripe_value(session, "id"), "stripe_bind_failed")
            return jsonify(
                ok=False,
                code="ORDER_BIND_FAILED",
                error="Nova could not secure the merchandise order.",
            ), 500

        return jsonify(
            ok=True,
            orderId=order_id,
            sku=sku,
            size=option or None,
            checkoutUrl=session.url,
            stripeSessionId=session.id,
            currency=currency,
            merchandiseSubtotalCents=int(
                order_row.get("merchandise_subtotal_cents") or 0
            ),
            rewardPointsReserved=reward_points,
            rewardDiscountCents=discount_cents,
            merchandiseCashDueCents=cash_due,
            shippingAmountCents=shipping_cents,
            preTaxTotalCents=(
                cash_due + shipping_cents
            ),
            taxCalculatedAtCheckout=True,
            expiresAt=order_row.get("expires_at"),
        )

    @app.get("/api/merch/order/<order_id>")
    def merch_order_status(order_id: str):
        user, auth_error = _authenticated_user()
        if auth_error:
            return auth_error

        try:
            order = _get_order(str(UUID(order_id)))
        except ValueError:
            order = None
        if not order or str(order.get("user_id")) != str(user.get("id")):
            return jsonify(ok=False, error="Order not found."), 404

        fields = ("id", "sku", "title_snapshot", "status", "created_at", "paid_at",
                  "payment_total_cents", "currency", "size")
        reply = jsonify(ok=True, order={key: order.get(key) for key in fields})
        reply.headers["Cache-Control"] = "no-store, private"
        return reply

    @app.post("/api/merch/checkout/cancel")
    def merch_checkout_cancel():
        user, auth_error = _authenticated_user()
        if auth_error:
            return auth_error

        body = request.get_json(silent=True)
        try:
            order_id = str(UUID(str((body.get("orderId") or body.get("order_id")) if isinstance(body, dict) else "")))
        except ValueError:
            return jsonify(ok=False, error="Invalid order id."), 400

        order = _get_order(order_id)
        if not order or str(order.get("user_id")) != str(user.get("id")):
            return jsonify(ok=False, error="Order not found."), 404

        changed = _cancel_pending(order, "cancelled_by_user")
        return jsonify(ok=True, cancelled=bool(changed))

    @app.get("/checkout/merch/cancel")
    def merch_cancel_landing():
        order_id = str(request.args.get("order_id") or "").strip()
        token = str(request.args.get("token") or "").strip()

        valid = False
        if order_id and token:
            try:
                order = _get_order(str(UUID(order_id)))
                expected = str(
                    ((order or {}).get("metadata") or {}).get("cancelTokenHash")
                    or ""
                )
                actual = _cancel_token_hash(token)
                if expected and hmac.compare_digest(expected, actual):
                    valid = _cancel_pending(order, "cancelled_from_stripe")
            except Exception as error:
                print("[merch] cancel landing error:", type(error).__name__)

        title = "Checkout cancelled" if valid else "Check your order"
        message = (
            "No merchandise payment was completed. Any held Nova Rewards were released."
            if valid
            else "Return to Nova Tutoring to check your merchandise order."
        )

        return Response(
            _landing_page(title, message),
            status=200,
            mimetype="text/html",
        )

    @app.get("/checkout/merch/success")
    def merch_success_landing():
        session_id = str(request.args.get("session_id") or "").strip()
        finalized = False

        if session_id and stripe_module and stripe_key:
            try:
                session = stripe_module.checkout.Session.retrieve(session_id)
                result = _finalize_session(session)
                finalized = (
                    result.get("order_status") == "paid"
                    or result.get("payment_status") == "paid"
                )
            except Exception as error:
                print("[merch] success landing finalize warning:", type(error).__name__)

        if finalized:
            title = "Payment received"
            message = (
                "Your Nova merchandise order is confirmed. "
                "Open Nova Tutoring to see your updated Rewards balance."
            )
        else:
            title = "Payment processing"
            message = (
                "Stripe is finishing your payment confirmation. "
                "Your Nova order will update automatically."
            )

        return Response(
            _landing_page(title, message),
            status=200,
            mimetype="text/html",
        )

    @app.post("/api/merch/stripe/webhook")
    def merch_stripe_webhook():
        if not webhook_key:
            return jsonify(
                ok=False,
                code="WEBHOOK_NOT_CONFIGURED",
                error="Merchandise Stripe webhook is not configured.",
            ), 503

        signature = request.headers.get("Stripe-Signature") or ""
        payload = request.get_data(cache=False, as_text=False)

        try:
            event = stripe_module.Webhook.construct_event(
                payload,
                signature,
                webhook_key,
            )
        except Exception as error:
            print("[merch] invalid Stripe webhook:", type(error).__name__)
            return jsonify(ok=False, error="Invalid webhook."), 400

        event_type = str(_stripe_value(event, "type", "") or "")
        # A correctly signed event from the other Stripe mode must never mark
        # an order paid in this environment (including test-to-live replays).
        expected_live = True if stripe_key.startswith(("sk_live_", "rk_live_")) else (
            False if stripe_key.startswith(("sk_test_", "rk_test_")) else None
        )
        if expected_live is not None and _stripe_value(event, "livemode") is not expected_live:
            return jsonify(ok=False, error="Stripe event mode does not match this checkout."), 400
        event_data = _stripe_value(event, "data", {}) or {}
        data_object = _stripe_value(event_data, "object", {}) or {}

        nova_checkout_events = (
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
            "checkout.session.expired",
            "checkout.session.async_payment_failed",
        )

        # This Stripe account may also receive non-Nova Checkout events.
        # A valid Nova merch session always carries nova_merch_order_id.
        # Ignore unrelated Checkout Sessions instead of returning 500/retrying.
        if event_type in nova_checkout_events:
            metadata = _stripe_mapping(_stripe_value(data_object, "metadata", {}))
            order_id = str(
                metadata.get("nova_merch_order_id") or ""
            ).strip()
            if not order_id:
                return jsonify(ok=True, ignored=True)

        try:
            if event_type in (
                "checkout.session.completed",
                "checkout.session.async_payment_succeeded",
            ):
                finalize_result = _finalize_session(
                    data_object
                )

                if (
                    finalize_result.get("order_status")
                    in ("paid", "fulfilled")
                    or finalize_result.get("payment_status")
                    == "paid"
                ):
                    _deliver_paid_order_notifications(
                        str(finalize_result.get("order_id"))
                    )

            elif event_type in (
                "checkout.session.expired",
                "checkout.session.async_payment_failed",
            ):
                order = _get_order(order_id)
                session_id = _stripe_value(data_object, "id")
                if order and session_id and order.get("payment_reference") == session_id and order.get(
                    "status"
                ) not in ("paid", "fulfilled"):
                    _cancel_order(order_id, "expired")

        except Exception as error:
            # Return non-2xx so Stripe retries a transient finalization failure.
            print("[merch] webhook processing failed:", type(error).__name__)
            return jsonify(ok=False, error="Webhook processing failed."), 500

        return jsonify(ok=True)

    @app.post("/api/merch/printful/webhook")
    def merch_printful_webhook():
        if not printful_fulfillment.fulfillment_enabled():
            return jsonify(
                ok=False,
                error="Printful fulfillment is not enabled.",
            ), 503

        expected = printful_fulfillment.webhook_secret()
        if not expected:
            return jsonify(
                ok=False,
                error="Printful webhook is not configured.",
            ), 503

        presented = printful_fulfillment.presented_webhook_secrets(
            request.args,
            request.headers,
        )
        if not printful_fulfillment.webhook_secret_matches(
            presented,
            expected,
        ):
            print("[merch] invalid Printful webhook")
            return jsonify(ok=False, error="Invalid webhook."), 401

        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return jsonify(ok=False, error="Invalid webhook."), 400

        def find_order(external_id: str, printful_order_id: str):
            nova_order_id = printful_fulfillment.order_id_from_external(
                external_id
            )
            if nova_order_id:
                found = _get_fulfillment_order(nova_order_id)
                if found:
                    return found
            token = str(printful_order_id or "").strip()
            if token.isdigit() and 1 <= len(token) <= 20:
                rows = _rest_get(
                    "merch_orders",
                    {
                        "printful_order_id": f"eq.{token}",
                        "select": fulfillment_columns,
                        "limit": 1,
                    },
                )
                return rows[0] if rows else None
            return None

        def update_order(row_id: str, patch: dict) -> None:
            parsed = str(UUID(str(row_id)))
            _rest_patch(
                "merch_orders",
                {"id": f"eq.{parsed}"},
                patch,
            )

        def email_tracking(order: dict) -> None:
            recipient = _customer_email_for(order)
            if not recipient:
                return
            _send_notification(
                kind="customer_tracking",
                order=order,
                recipient=recipient,
            )

        def email_owner(order: dict) -> None:
            _notify_printful_owner(
                "owner_printful_failure",
                order,
            )

        try:
            result = printful_fulfillment.apply_webhook(
                payload,
                find_order=find_order,
                update_order=update_order,
                email_tracking=email_tracking,
                email_owner=email_owner,
            )
        except printful_fulfillment.WebhookRetry:
            return jsonify(
                ok=False,
                error="Webhook processing failed.",
            ), 500
        except Exception as error:
            print(
                "[merch] printful webhook failed:",
                type(error).__name__,
            )
            return jsonify(
                ok=False,
                error="Webhook processing failed.",
            ), 500

        return jsonify(
            ok=True,
            ignored=bool(result.get("ignored")),
        )

    def _landing_page(title: str, message: str) -> str:
        safe_title = html.escape(title)
        safe_message = html.escape(message)

        return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Nova Tutoring — {safe_title}</title>
  <style>
    body {{
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      box-sizing: border-box;
      background: #090912;
      color: #fff;
      font-family: -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    }}
    .card {{
      width: min(100%, 440px);
      padding: 28px;
      border-radius: 22px;
      border: 1px solid #8b74ff;
      background: #151522;
      text-align: center;
    }}
    h1 {{ margin: 0 0 12px; }}
    p {{ color: #c9c9d8; line-height: 1.55; }}
    a {{
      display: inline-block;
      margin-top: 16px;
      padding: 12px 18px;
      border-radius: 12px;
      background: #8b74ff;
      color: white;
      text-decoration: none;
      font-weight: 800;
    }}
  </style>
</head>
<body>
  <main class="card">
    <h1>{safe_title}</h1>
    <p>{safe_message}</p>
    <a href="nova://">Open Nova Tutoring</a>
  </main>
</body>
</html>"""
