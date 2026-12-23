#!/usr/bin/env python3
"""Create one pillow Checkout Session in Stripe TEST mode.

Does not confirm a payment, send email, or call Printful. Refuses sk_live_
and rk_live_ keys. The charged amount is the server catalog price for
pillow_nova_16 ($59.00), sent as price_data. Live price ids in
server/prices.json are not used here; they belong to the live account and
will not resolve under a test key.

The signed webhook half of the order is covered by
server/tests/test_merch_pillow_sandbox.py, which uses Stripe's signature
verifier and a synthetic session. Point `stripe listen` at an isolated
backend only after that test passes. Do not set MERCH_CHECKOUT_ENABLED on
Render from this script.

Usage:
  STRIPE_SECRET_KEY=sk_test_... python scripts/merch-pillow-stripe-sandbox.py
"""

from __future__ import annotations

import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "server"))

from merch_stripe_sandbox import (  # noqa: E402
    PILLOW_SANDBOX_SKU,
    pillow_sandbox_amount_cents,
    stripe_test_key_from_env,
)


def main() -> int:
    try:
        key = stripe_test_key_from_env()
    except RuntimeError as error:
        print(error, file=sys.stderr)
        return 2

    amount = pillow_sandbox_amount_cents(PILLOW_SANDBOX_SKU)
    import stripe

    stripe.api_key = key
    session = stripe.checkout.Session.create(
        mode="payment",
        success_url="https://example.invalid/checkout/merch/success?session_id={CHECKOUT_SESSION_ID}",
        cancel_url="https://example.invalid/checkout/merch/cancel",
        line_items=[
            {
                "quantity": 1,
                "price_data": {
                    "currency": "usd",
                    "unit_amount": amount,
                    "product_data": {
                        "name": "Nova Pillow (16 inch)",
                        "tax_code": "txcd_99999999",
                    },
                    "tax_behavior": "exclusive",
                },
            }
        ],
        metadata={"nova_sku": PILLOW_SANDBOX_SKU, "nova_sandbox": "pillow"},
    )
    print("sku", PILLOW_SANDBOX_SKU)
    print("unit_amount_cents", amount)
    print("session", session.id)
    print("livemode", session.livemode)
    print("No notification was sent and no Printful order was created.")
    print("Finish the signed webhook against an isolated backend, not production.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
