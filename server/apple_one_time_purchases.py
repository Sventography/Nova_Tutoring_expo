"""Server-verified one-time Apple In-App Purchases.

Coin packs, themes, cursors, Ask memory, Ask styles, companions, and the
retired neon bundle are granted only after the App Store Server API returns
a signed transaction and SignedDataVerifier checks the JWS certificate chain.
The same helpers back Nova AI subscriptions. Client-decoded receipts are
never accepted.

APPLE_ONE_TIME_PURCHASES_ENABLED defaults off. The shop flag stays off until
that value is true and production Apple verification is configured, including
APPLE_APP_ID. Digital goods are not fulfilled through any card checkout.
Apple REFUND notifications claw the grant back, and REFUND_REVERSED restores it.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from typing import Any, Callable

import requests
from flask import Flask, jsonify, request

from apple_subscriptions import (
    APPLE_PLAN_BY_PRODUCT_ID,
    _apple_configuration,
    _enum_text,
    _lookup_transaction,
    _text,
    _uuid_text,
    apple_subscription_configuration_status,
)

BUNDLE_ID = "com.sventography.novatutoring.ios"
TRANSACTION_ID = re.compile(r"^[0-9]{1,64}$")
FLAG = "APPLE_ONE_TIME_PURCHASES_ENABLED"


@dataclass(frozen=True)
class OneTimeProduct:
    product_id: str
    kind: str
    coins: int
    item_ids: tuple[str, ...]
    ask_memory_tier: str | None = None
    ask_memory_limit: int | None = None
    sellable: bool = True


def _product(
    product_id: str,
    kind: str,
    coins: int = 0,
    items: tuple[str, ...] = (),
    tier: str | None = None,
    limit: int | None = None,
    sellable: bool = True,
) -> OneTimeProduct:
    return OneTimeProduct(
        product_id=product_id,
        kind=kind,
        coins=coins,
        item_ids=items,
        ask_memory_tier=tier,
        ask_memory_limit=limit,
        sellable=sellable,
    )


# Apple product id -> server grant. Item ids are the Shop ownership keys.
# bundle_neon is retired: a verified historical transaction can still restore
# its contents, and the Shop does not offer it for sale.
ONE_TIME_PRODUCTS: dict[str, OneTimeProduct] = {
    product.product_id: product
    for product in (
        _product("coins_1000", "consumable", coins=1000),
        _product("coins_5000", "consumable", coins=5000),
        _product("cursor_glow", "non_consumable", items=("cursor_glow",)),
        _product("cursor_orb", "non_consumable", items=("cursor_orb",)),
        _product("cursor_star_trail", "non_consumable", items=("cursor_star_trail",)),
        _product("theme_neon", "non_consumable", items=("theme_neon",)),
        _product("theme_starry", "non_consumable", items=("theme_starry",)),
        _product("theme_pink", "non_consumable", items=("theme_pink",)),
        _product("theme_dark", "non_consumable", items=("theme_dark",)),
        _product("theme_mint", "non_consumable", items=("theme_mint",)),
        _product("theme_glitter", "non_consumable", items=("theme_glitter",)),
        _product("theme_black_gold", "non_consumable", items=("theme_black_gold",)),
        _product("theme_crimson_dream", "non_consumable", items=("theme_crimson",)),
        _product("theme_emerald_wave", "non_consumable", items=("theme_emerald",)),
        _product("theme_neon_purple", "non_consumable", items=("theme_neon_purple",)),
        _product("theme_silver_frost", "non_consumable", items=("theme_silver",)),
        _product("ask_memory_tier1", "non_consumable", items=("ask_memory_tier1",), tier="tier1", limit=20),
        _product("ask_memory_tier2", "non_consumable", items=("ask_memory_tier2",), tier="tier2", limit=50),
        _product("ask_memory_tier3", "non_consumable", items=("ask_memory_tier3",), tier="tier3", limit=100),
        _product("ask_memory_tier4", "non_consumable", items=("ask_memory_tier4",), tier="tier4", limit=250),
        _product("ask_personality_calm_focus", "non_consumable", items=("ask_personality_calm_focus",)),
        _product("ask_personality_coach", "non_consumable", items=("ask_personality_coach",)),
        _product("ask_personality_playful", "non_consumable", items=("ask_personality_playful",)),
        _product("ask_personality_storyteller", "non_consumable", items=("ask_personality_storyteller",)),
        _product("companion_mecha_owl", "non_consumable", items=("companion:mecha_owl",)),
        _product("companion_chrono_fox", "non_consumable", items=("companion:chrono_fox",)),
        _product("companion_celestra", "non_consumable", items=("companion:celestra",)),
        _product("companion_axolotl_oracle", "non_consumable", items=("companion:axolotl_oracle",)),
        _product("companion_astral_nova", "non_consumable", items=("companion:astral_nova",)),
        _product("companion_aetherwyrm", "non_consumable", items=("companion:aetherwyrm",)),
        _product("companion_nova_bunny_1", "non_consumable", items=("companion:nova_bunny",)),
        _product("companion_balloons", "non_consumable", items=("companion:balloons",)),
        _product("companion_hearts", "non_consumable", items=("companion:hearts",)),
        _product("companion_sleepy_moon", "non_consumable", items=("companion:sleepy_moon",)),
        _product("companion_star_blow", "non_consumable", items=("companion:star_blow",)),
        _product("companion_star_explode", "non_consumable", items=("companion:star_explode",)),
        _product("companion_star_throw", "non_consumable", items=("companion:star_throw",)),
        _product("companion_party_3d", "non_consumable", items=("companion:party_3d",)),
        _product("companion_party_3d_2", "non_consumable", items=("companion:party_3d_2",)),
        _product("companion_coins_rain", "non_consumable", items=("companion:coins_rain",)),
        _product("companion_reading_buddy", "non_consumable", items=("companion:reading_buddy",)),
        _product("bundle_neon", "non_consumable", items=("theme_neon", "cursor_orb"), sellable=False),
    )
}


@dataclass(frozen=True)
class OneTimeGrant:
    transaction_id: str
    original_transaction_id: str
    account_id: str
    product_id: str
    environment: str
    kind: str
    coins: int
    item_ids: tuple[str, ...]
    ask_memory_tier: str | None
    ask_memory_limit: int | None


def sellable_product_ids() -> list[str]:
    return [
        product_id
        for product_id, product in ONE_TIME_PRODUCTS.items()
        if product.sellable
    ]


def one_time_purchase_flag_enabled() -> bool:
    return _text(os.getenv(FLAG)).lower() == "true"


def one_time_purchases_enabled() -> bool:
    """True only when the flag is on and production Apple verification can run.

    sandbox_ready is not enough: a missing APPLE_APP_ID makes production
    lookups fail after StoreKit has already charged the account.
    """
    if not one_time_purchase_flag_enabled():
        return False
    status = apple_subscription_configuration_status()
    return bool(status.get("production_ready"))


def apple_one_time_configuration_status() -> dict[str, Any]:
    flag_enabled = one_time_purchase_flag_enabled()
    apple = apple_subscription_configuration_status()
    production_ready = bool(apple.get("production_ready"))
    enabled = flag_enabled and production_ready
    return {
        "flag_enabled": flag_enabled,
        "apple_ready": production_ready,
        "production_ready": production_ready,
        "enabled": enabled,
        "products": len(sellable_product_ids()) if enabled else 0,
    }


def _environment_name(value: Any) -> str:
    raw = _enum_text(value).lower()
    if raw == "sandbox":
        return "sandbox"
    if raw == "production":
        return "production"
    return ""


def _purchase_kind(value: Any) -> str:
    raw = (
        _enum_text(value)
        .replace("_", "-")
        .replace(" ", "-")
        .lower()
    )
    if raw == "consumable":
        return "consumable"
    if raw in {"non-consumable", "nonconsumable"}:
        return "non_consumable"
    return ""


def plan_one_time_grant(
    decoded: Any,
    *,
    account_id: str,
    requested_transaction_id: str,
    expected_product_id: str,
    verified_environment: str,
    bundle_id: str,
) -> OneTimeGrant:
    """Build a grant from an already-verified Apple transaction.

    `decoded` must come from SignedDataVerifier after the App Store Server
    API lookup. This function does not accept a client JSON body as proof.
    """
    environment = _environment_name(verified_environment)
    if environment not in {"production", "sandbox"}:
        raise ValueError("Environment mismatch")
    if _environment_name(getattr(decoded, "environment", None)) != environment:
        raise ValueError("Environment mismatch")

    signed_bundle = _text(getattr(decoded, "bundleId", None))
    if not signed_bundle or signed_bundle != _text(bundle_id):
        raise ValueError("Wrong app")

    transaction_id = _text(getattr(decoded, "transactionId", None))
    original_transaction_id = _text(
        getattr(decoded, "originalTransactionId", None)
    )
    requested = _text(requested_transaction_id)
    if (
        not TRANSACTION_ID.fullmatch(transaction_id)
        or transaction_id != requested
        or not TRANSACTION_ID.fullmatch(original_transaction_id)
    ):
        raise ValueError("Invalid transaction")

    owner = _uuid_text(account_id)
    token = _uuid_text(getattr(decoded, "appAccountToken", None))
    if not owner or not token or owner != token:
        raise ValueError("Account mismatch")

    if (
        getattr(decoded, "revocationDate", None) is not None
        or getattr(decoded, "revocationReason", None) is not None
    ):
        raise ValueError("Revoked transaction")

    if _enum_text(getattr(decoded, "inAppOwnershipType", None)) != "PURCHASED":
        raise ValueError("Unsupported ownership")

    product_id = _text(getattr(decoded, "productId", None))
    if product_id in APPLE_PLAN_BY_PRODUCT_ID:
        raise ValueError("Subscription product")
    product = ONE_TIME_PRODUCTS.get(product_id)
    if product is None:
        raise ValueError("Unreviewed product")

    expected = _text(expected_product_id)
    if not expected or expected != product_id:
        raise ValueError("Product mismatch")

    if _purchase_kind(getattr(decoded, "type", None)) != product.kind:
        raise ValueError("Product type mismatch")

    quantity = getattr(decoded, "quantity", None)
    if type(quantity) is not int or quantity != 1:
        raise ValueError("Unsupported quantity")

    return OneTimeGrant(
        transaction_id=transaction_id,
        original_transaction_id=original_transaction_id,
        account_id=owner,
        product_id=product_id,
        environment=environment,
        kind=product.kind,
        coins=product.coins,
        item_ids=product.item_ids,
        ask_memory_tier=product.ask_memory_tier,
        ask_memory_limit=product.ask_memory_limit,
    )


def _json(payload: dict[str, Any], status: int):
    response = jsonify(payload)
    response.headers["Cache-Control"] = "no-store"
    return response, status


def _rpc_headers(service_role_key: str) -> dict[str, str]:
    # Same shape as merch checkout RPC calls. Prefer: return=minimal would
    # hide the JSON status after a successful grant.
    return {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Content-Type": "application/json",
    }


def _read_rpc_object(response: requests.Response, name: str) -> dict[str, Any]:
    if response.status_code >= 400:
        raise RuntimeError(f"Supabase RPC {name} failed: HTTP {response.status_code}")
    if not response.text.strip():
        raise RuntimeError(f"Supabase RPC {name} returned an empty body")
    try:
        payload = response.json()
    except Exception as error:
        raise RuntimeError(f"Supabase RPC {name} returned invalid JSON") from error
    if isinstance(payload, list):
        payload = payload[0] if payload else None
    if not isinstance(payload, dict):
        raise RuntimeError(f"Supabase RPC {name} returned an unexpected payload")
    return payload


def _grant_purchase(
    *,
    supabase_url: str,
    service_role_key: str,
    grant: OneTimeGrant,
) -> dict[str, Any]:
    response = requests.post(
        f"{supabase_url.rstrip('/')}/rest/v1/rpc/nova_grant_apple_one_time_purchase",
        headers=_rpc_headers(service_role_key),
        json={
            "p_user_id": grant.account_id,
            "p_transaction_id": grant.transaction_id,
            "p_original_transaction_id": grant.original_transaction_id,
            "p_product_id": grant.product_id,
            "p_environment": grant.environment,
            "p_kind": grant.kind,
            "p_coins": grant.coins,
            "p_item_ids": list(grant.item_ids),
            "p_ask_memory_tier": grant.ask_memory_tier,
            "p_ask_memory_limit": grant.ask_memory_limit,
        },
        timeout=15,
    )
    payload = _read_rpc_object(response, "nova_grant_apple_one_time_purchase")
    status = _text(payload.get("status"))
    if status not in {"granted", "replay", "conflict", "restored", "revoked"}:
        raise RuntimeError("Apple purchase grant returned an unexpected status")
    return payload


REFUND_REVOKED = {
    "REFUND": True,
    "REFUND_REVERSED": False,
}


def apply_one_time_refund_notification(
    *,
    supabase_url: str,
    service_role_key: str,
    notification_type: str,
    product_id: str,
    transaction_id: str,
    signed_at: str | None = None,
    original_transaction_id: str | None = None,
) -> dict[str, Any] | None:
    """Claw back or restore one ledger row from an App Store refund notification.

    Returns None when the notification is not a one-time refund, so subscription
    handling can keep its existing path. A signedDate older than the last
    applied change is ignored. A malformed transaction id is ignored without
    asking Apple to retry.
    """
    if product_id not in ONE_TIME_PRODUCTS:
        return None
    if notification_type not in REFUND_REVOKED:
        return None
    if not TRANSACTION_ID.fullmatch(_text(transaction_id)):
        print(
            "[apple-purchases] refund notification ignored",
            {
                "notification_type": notification_type,
                "reason": "malformed_transaction_id",
            },
        )
        return {"status": "ignored"}
    if not (supabase_url and service_role_key):
        raise RuntimeError("Purchase storage is not configured.")

    original = _text(original_transaction_id)
    payload_json = {
        "p_transaction_id": _text(transaction_id),
        "p_revoked": REFUND_REVOKED[notification_type],
        "p_signed_at": signed_at,
        "p_original_transaction_id": original if TRANSACTION_ID.fullmatch(original) else None,
        "p_product_id": product_id,
    }
    response = requests.post(
        f"{supabase_url.rstrip('/')}/rest/v1/rpc/nova_apply_apple_one_time_revocation",
        headers=_rpc_headers(service_role_key),
        json=payload_json,
        timeout=15,
    )
    # A database that still has only the two-argument function can apply the
    # refund. Extra arguments would miss that overload again, so the retry
    # sends just the transaction id and whether it is revoked.
    if response.status_code == 404:
        response = requests.post(
            f"{supabase_url.rstrip('/')}/rest/v1/rpc/nova_apply_apple_one_time_revocation",
            headers=_rpc_headers(service_role_key),
            json={
                "p_transaction_id": payload_json["p_transaction_id"],
                "p_revoked": payload_json["p_revoked"],
            },
            timeout=15,
        )
    payload = _read_rpc_object(response, "nova_apply_apple_one_time_revocation")
    status = _text(payload.get("status"))
    if status not in {"revoked", "restored", "replay", "missing", "stale", "ignored"}:
        raise RuntimeError("Apple revocation returned an unexpected status")
    return payload


def register_apple_one_time_purchase_routes(
    app: Flask,
    *,
    supabase_url: str,
    service_role_key: str,
    extract_bearer_token: Callable[[], str | None],
    verify_access_token: Callable[[str], dict[str, Any] | None],
) -> None:
    def authenticated_user():
        if not (supabase_url and service_role_key):
            return None, _json(
                {
                    "ok": False,
                    "error": "Purchase storage is not configured.",
                },
                503,
            )
        access_token = extract_bearer_token()
        if not access_token:
            return None, _json(
                {
                    "ok": False,
                    "error": "A signed-in Nova account is required.",
                },
                401,
            )
        try:
            verified_user = verify_access_token(access_token)
        except Exception as error:
            print(
                "[apple-purchases] auth exception:",
                type(error).__name__,
            )
            return None, _json(
                {
                    "ok": False,
                    "error": "Nova could not verify the signed-in account.",
                },
                503,
            )
        user_id = _uuid_text((verified_user or {}).get("id"))
        if (
            not user_id
            or not isinstance(verified_user, dict)
            or verified_user.get("is_anonymous")
        ):
            return None, _json(
                {
                    "ok": False,
                    "error": "The signed-in Nova account could not be verified.",
                },
                401,
            )
        return user_id, None

    def handle(restore: bool):
        if not one_time_purchases_enabled():
            return _json(
                {
                    "ok": False,
                    "error": "One-time Apple purchases are not enabled.",
                },
                403,
            )

        user_id, failure = authenticated_user()
        if failure:
            return failure

        body = request.get_json(silent=True) or {}
        if not isinstance(body, dict):
            return _json({"ok": False, "error": "Invalid purchase request."}, 400)

        transaction_id = _text(
            body.get("transaction_id")
            or body.get("transactionId")
        )
        expected_product_id = _text(
            body.get("product_id") or body.get("productId")
        )
        environment_hint = _text(
            body.get("environment") or body.get("store_environment")
        )
        if not transaction_id or not expected_product_id:
            return _json(
                {
                    "ok": False,
                    "error": "An Apple transaction and product id are required.",
                },
                400,
            )

        try:
            environment_name, decoded = _lookup_transaction(
                transaction_id,
                environment_hint,
            )
        except LookupError as error:
            print("[apple-purchases] transaction not found:", repr(error))
            return _json({"ok": False, "error": str(error)}, 404)
        except RuntimeError as error:
            print("[apple-purchases] configuration error:", repr(error))
            return _json(
                {
                    "ok": False,
                    "error": "Apple purchase verification is not fully configured.",
                },
                503,
            )
        except Exception as error:
            print("[apple-purchases] Apple verification failed:", repr(error))
            return _json(
                {
                    "ok": False,
                    "error": "Apple could not verify this purchase.",
                },
                502,
            )

        try:
            grant = plan_one_time_grant(
                decoded,
                account_id=user_id,
                requested_transaction_id=transaction_id,
                expected_product_id=expected_product_id,
                verified_environment=environment_name,
                bundle_id=_apple_configuration()["bundle_id"],
            )
        except ValueError as error:
            message = str(error)
            status = 409 if message in {
                "Account mismatch",
                "Product mismatch",
                "Unsupported ownership",
            } else 400
            if message == "Revoked transaction":
                return _json(
                    {
                        "ok": False,
                        "status": "revoked",
                        "permanent": False,
                        "error": (
                            "Apple refunded this purchase, so it is not on "
                            "your Nova account. If Apple reverses the refund, "
                            "restore purchases to add it back. You do not need "
                            "to buy it again."
                        ),
                    },
                    409,
                )
            public = {
                "Account mismatch":
                    "This purchase could not be linked to the signed-in Nova account.",
                "Product mismatch":
                    "The purchased product does not match the selected item.",
                "Unsupported ownership":
                    "Family-shared purchases are not added to this Nova account.",
                "Revoked transaction":
                    "Apple revoked this purchase.",
                "Subscription product":
                    "This Apple product is not a one-time Nova purchase.",
                "Unreviewed product":
                    "This Apple product is not a one-time Nova purchase.",
                "Product type mismatch":
                    "Apple reported a different product type than Nova expected.",
                "Unsupported quantity":
                    "Nova can only grant a quantity of one.",
                "Invalid transaction":
                    "Apple returned an invalid transaction identifier.",
                "Environment mismatch":
                    "Apple returned an unexpected purchase environment.",
                "Wrong app":
                    "This purchase belongs to a different app.",
            }.get(message, "Nova could not accept this Apple purchase.")
            permanent = status == 400 or message == "Product mismatch"
            return _json(
                {"ok": False, "error": public, "permanent": permanent},
                status,
            )

        if restore and grant.kind != "non_consumable":
            return _json(
                {
                    "ok": False,
                    "error": "Only non-consumable Apple purchases can be restored.",
                    "permanent": False,
                },
                400,
            )

        try:
            saved = _grant_purchase(
                supabase_url=supabase_url,
                service_role_key=service_role_key,
                grant=grant,
            )
        except Exception as error:
            print("[apple-purchases] grant failed:", repr(error))
            return _json(
                {
                    "ok": False,
                    "error": (
                        "Nova verified the Apple purchase but could not save it."
                    ),
                },
                503,
            )

        if saved.get("status") == "conflict":
            return _json(
                {
                    "ok": False,
                    "error": "That Apple purchase is already linked to another Nova account.",
                    "permanent": True,
                },
                409,
            )

        if saved.get("status") == "revoked":
            return _json(
                {
                    "ok": False,
                    "status": "revoked",
                    "permanent": False,
                    "error": (
                        "Apple refunded this purchase, so it is not on "
                        "your Nova account. If Apple reverses the refund, "
                        "restore purchases to add it back. You do not need "
                        "to buy it again."
                    ),
                },
                409,
            )

        already_granted = saved.get("status") == "replay"
        net_coins = saved.get("coins")
        if already_granted or net_coins is None:
            net_coins = 0 if already_granted else grant.coins
        print(
            "[apple-purchases] verified:",
            {
                "user_id": user_id,
                "product_id": grant.product_id,
                "environment": grant.environment,
                "kind": grant.kind,
                "replay": already_granted,
                "restore": restore,
            },
        )
        return _json(
            {
                "ok": True,
                "verified": True,
                "already_granted": already_granted,
                "restored": restore,
                "product_id": grant.product_id,
                "kind": grant.kind,
                "status": saved.get("status"),
                "coins": net_coins,
                "debt_paid": saved.get("debt_paid") or 0,
                "item_ids": list(grant.item_ids),
                "balance": saved.get("balance"),
                "environment": grant.environment,
                "transaction_id": grant.transaction_id,
            },
            200,
        )

    @app.get("/api/apple-purchases/config")
    def apple_one_time_config():
        enabled = one_time_purchases_enabled()
        return _json(
            {
                "ok": True,
                "enabled": enabled,
                "products": sellable_product_ids() if enabled else [],
            },
            200,
        )

    @app.post("/api/apple-purchases/verify")
    def verify_apple_one_time_purchase():
        return handle(False)

    @app.post("/api/apple-purchases/restore")
    def restore_apple_one_time_purchase():
        return handle(True)
