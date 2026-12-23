"""Stripe TEST-mode guard for one pillow checkout.

Live price ids in server/prices.json belong to the live account. This
helper never reads them and never accepts a live secret key. The checkout
amount comes from merch_catalog.
"""

from __future__ import annotations

import os

from merch_catalog import catalog_quote

PILLOW_SANDBOX_SKU = "pillow_nova_16"
_LIVE_PREFIXES = ("sk_live_", "rk_live_")


class LiveStripeKeyRefused(RuntimeError):
    """A live Stripe secret was offered to the sandbox."""


def require_stripe_test_key(key: str | None) -> str:
    text = str(key or "").strip()
    lowered = text.lower()
    if lowered.startswith(_LIVE_PREFIXES) or "live" in lowered.split("_")[:3]:
        raise LiveStripeKeyRefused("Refusing to run the pillow sandbox against a live Stripe key.")
    if not text.startswith("sk_test_"):
        raise LiveStripeKeyRefused("The pillow sandbox requires a Stripe test secret (sk_test_).")
    return text


def pillow_sandbox_amount_cents(sku: str = PILLOW_SANDBOX_SKU) -> int:
    quote = catalog_quote(sku)
    if quote is None:
        raise RuntimeError("Pillow sandbox SKU is not in the server catalog.")
    return int(quote["price_cents"])


def stripe_test_key_from_env() -> str:
    return require_stripe_test_key(os.environ.get("STRIPE_SECRET_KEY"))
