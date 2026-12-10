"""Physical merchandise SKUs the Shop can send to checkout.

Printful fulfillment maps each purchasable SKU here onto
merch_printful_variants. Pillow variant ids are filled in after the
custom-shaped pillow product exists in Printful. Plushies are listed so
the catalog matches the Shop, and they are not purchasable.

PILLOW_PRICE_CENTS is a placeholder. Printful's shaped-pillow base is
about $15–19, so 5900 cents leaves roughly $40 before payment fees.
"""

from __future__ import annotations

PILLOW_PRICE_CENTS = 5900

PLUSHIE_SKUS = (
    "plushie_nova_pajamas",
    "plushie_bunny_classic",
    "plushie_bunny_white",
    "plushie_star",
    "plushie_bunny_book",
    "plushie_devil",
    "plushie_purple",
)

MERCH_CATALOG = {
    "pillow_nova": {
        "title": "Nova Pillow",
        "price_cents": PILLOW_PRICE_CENTS,
        "category": "tangibles",
        "purchasable": True,
        "printful": True,
    },
    "pillow_lunis": {
        "title": "Lunis Pillow",
        "price_cents": PILLOW_PRICE_CENTS,
        "category": "tangibles",
        "purchasable": True,
        "printful": True,
    },
    **{
        sku: {
            "title": sku,
            "price_cents": 6000,
            "category": "plushies",
            "purchasable": False,
            "printful": False,
            "coming_later": True,
        }
        for sku in PLUSHIE_SKUS
    },
}


def purchasable_skus() -> tuple[str, ...]:
    return tuple(
        sku for sku, row in MERCH_CATALOG.items() if row.get("purchasable")
    )
