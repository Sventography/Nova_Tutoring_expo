"""Physical merchandise SKUs the Shop can send to checkout.

Printful fulfillment maps each purchasable SKU here onto
merch_printful_variants. The inactive template points both pillows at
Printful Custom Shaped Pillow (product 743), medium 16×16, variant
19123. Plushies are listed so the catalog matches the Shop, and they
are not purchasable.

PILLOW_PRICE_CENTS stays 5900. Printful's medium shaped pillow is
$16.60, so that retail price still leaves margin before payment fees.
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
