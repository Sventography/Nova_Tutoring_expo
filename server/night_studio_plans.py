"""Canonical Night Studio consumer web and in-app prices.

All money is integer cents. Customer-facing savings compare web prices with
the matching in-app prices. Combined annual savings compare the annual web
price with twelve months of the monthly in-app price.
"""
from __future__ import annotations

from typing import Any


TIER_RANK = {"none": 0, "standard": 1, "premium": 2, "pro": 3}

PLANS: tuple[dict[str, Any], ...] = (
    {
        "id": "standard_monthly",
        "tier": "standard",
        "billing_period": "monthly",
        "name": "Standard Monthly",
        "web_cents": 1899,
        "iap_cents": 1999,
        "web_savings_percent": 5,
        "web_savings_cents": 100,
        "combined_annual_savings_cents": None,
        "preferred": False,
        "pro_badge": False,
        "interval": "month",
    },
    {
        "id": "premium_monthly",
        "tier": "premium",
        "billing_period": "monthly",
        "name": "Premium Monthly",
        "web_cents": 2759,
        "iap_cents": 2999,
        "web_savings_percent": 8,
        "web_savings_cents": 240,
        "combined_annual_savings_cents": None,
        "preferred": False,
        "pro_badge": False,
        "interval": "month",
    },
    {
        "id": "pro_monthly",
        "tier": "pro",
        "billing_period": "monthly",
        "name": "Pro Monthly",
        "web_cents": 4499,
        "iap_cents": 4999,
        "web_savings_percent": 10,
        "web_savings_cents": 500,
        "combined_annual_savings_cents": None,
        "preferred": False,
        "pro_badge": True,
        "interval": "month",
    },
    {
        "id": "standard_annual",
        "tier": "standard",
        "billing_period": "annual",
        "name": "Standard Annual",
        "web_cents": 7599,
        "iap_cents": 7999,
        "web_savings_percent": 5,
        "web_savings_cents": 400,
        "combined_annual_savings_cents": 16389,
        "preferred": False,
        "pro_badge": False,
        "interval": "year",
    },
    {
        "id": "premium_annual",
        "tier": "premium",
        "billing_period": "annual",
        "name": "Premium Annual",
        "web_cents": 22079,
        "iap_cents": 23999,
        "web_savings_percent": 8,
        "web_savings_cents": 1920,
        "combined_annual_savings_cents": 13909,
        "preferred": True,
        "pro_badge": False,
        "interval": "year",
    },
    {
        "id": "pro_annual",
        "tier": "pro",
        "billing_period": "annual",
        "name": "Pro Annual",
        "web_cents": 35999,
        "iap_cents": 39999,
        "web_savings_percent": 10,
        "web_savings_cents": 4000,
        "combined_annual_savings_cents": 23989,
        "preferred": False,
        "pro_badge": True,
        "interval": "year",
    },
)

PACKS: tuple[dict[str, Any], ...] = (
    {
        "id": "sessions_5",
        "name": "5-session top-up",
        "web_cents": 799,
        "min_tier": "standard",
        "kind": "sessions",
        "quantity": 5,
    },
    {
        "id": "voice_60",
        "name": "60 voice minutes",
        "web_cents": 999,
        "min_tier": "premium",
        "kind": "voice_minutes",
        "quantity": 60,
    },
    {
        "id": "voice_150",
        "name": "150 voice minutes",
        "web_cents": 1999,
        "min_tier": "premium",
        "kind": "voice_minutes",
        "quantity": 150,
    },
)

PLAN_BY_ID = {plan["id"]: plan for plan in PLANS}
PACK_BY_ID = {pack["id"]: pack for pack in PACKS}

APPLE_PRODUCT_BY_PLAN = {
    "night_studio_standard_monthly": "standard_monthly",
    "night_studio_premium_monthly": "premium_monthly",
    "night_studio_pro_monthly": "pro_monthly",
    "night_studio_standard_annual": "standard_annual",
    "night_studio_premium_annual": "premium_annual",
    "night_studio_pro_annual": "pro_annual",
}

DEMO_LIMIT_SECONDS = 600
ACTIVE_STATUSES = frozenset({"active", "trialing", "past_due"})


def format_usd(cents: int) -> str:
    return f"${cents / 100:.2f}"


def public_plan(plan: dict[str, Any]) -> dict[str, Any]:
    period = plan["billing_period"]
    suffix = "/mo" if period == "monthly" else "/yr"
    payload = {
        "id": plan["id"],
        "tier": plan["tier"],
        "billingPeriod": period,
        "name": plan["name"],
        "webCents": plan["web_cents"],
        "iapCents": plan["iap_cents"],
        "webPrice": format_usd(plan["web_cents"]) + suffix,
        "iapPrice": format_usd(plan["iap_cents"]) + suffix,
        "webSavingsPercent": plan["web_savings_percent"],
        "webSavingsCents": plan["web_savings_cents"],
        "preferred": plan["preferred"],
        "proBadge": plan["pro_badge"],
    }
    if plan["combined_annual_savings_cents"] is not None:
        payload["combinedAnnualSavingsCents"] = plan["combined_annual_savings_cents"]
        payload["combinedAnnualSavings"] = format_usd(plan["combined_annual_savings_cents"]) + "/yr"
    return payload


def public_pack(pack: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": pack["id"],
        "name": pack["name"],
        "webCents": pack["web_cents"],
        "webPrice": format_usd(pack["web_cents"]),
        "minTier": pack["min_tier"],
        "kind": pack["kind"],
        "quantity": pack["quantity"],
    }


def catalog_payload() -> dict[str, Any]:
    return {
        "ok": True,
        "currency": "usd",
        "plans": [public_plan(plan) for plan in PLANS],
        "packs": [public_pack(pack) for pack in PACKS],
        "demoLimitSeconds": DEMO_LIMIT_SECONDS,
    }


def higher_tier(left: str, right: str) -> str:
    return left if TIER_RANK.get(left, 0) >= TIER_RANK.get(right, 0) else right


def tier_meets(current: str, required: str) -> bool:
    return TIER_RANK.get(current, 0) >= TIER_RANK.get(required, 0)
