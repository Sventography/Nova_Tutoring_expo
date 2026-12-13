"""Physical merchandise SKUs the Shop can send to checkout.

Printful fulfillment maps each purchasable SKU here onto
merch_printful_variants. Pillows are Printful Custom Shaped Pillow
(product 743):

- 10 inch, variant 19122, 5500 cents
- 16 inch, variant 19123, 5900 cents
- 22 inch, variant 19124, 6900 cents

pillow_nova and pillow_lunis stay as aliases of the 16 inch SKUs.
Checkout reads these cents from this catalog. A client amount is rejected
before an order is created.

Plushies are listed so the catalog matches the Shop, and they are not
purchasable.
"""

from __future__ import annotations

PILLOW_PRICES_CENTS = {
    10: 5500,
    16: 5900,
    22: 6900,
}

PILLOW_PRINTFUL_VARIANTS = {
    10: 19122,
    16: 19123,
    22: 19124,
}

PILLOW_SKU_ALIASES = {
    "pillow_nova": "pillow_nova_16",
    "pillow_lunis": "pillow_lunis_16",
}

PLUSHIE_SKUS = (
    "plushie_nova_pajamas",
    "plushie_bunny_classic",
    "plushie_bunny_white",
    "plushie_star",
    "plushie_bunny_book",
    "plushie_devil",
    "plushie_purple",
)


class MerchNotPurchasable(Exception):
    """The SKU is in the catalog and the Shop must not sell it."""


def _pillow_row(character: str, inches: int) -> dict:
    name = "Nova" if character == "nova" else "Lunis"
    return {
        "title": f"{name} Pillow ({inches} inch)",
        "price_cents": PILLOW_PRICES_CENTS[inches],
        "category": "tangibles",
        "purchasable": True,
        "printful": True,
        "printful_variant_id": PILLOW_PRINTFUL_VARIANTS[inches],
        "character": name,
        "size_inches": inches,
    }


MERCH_CATALOG = {
    "pillow_nova_10": _pillow_row("nova", 10),
    "pillow_lunis_10": _pillow_row("lunis", 10),
    "pillow_nova_16": _pillow_row("nova", 16),
    "pillow_lunis_16": _pillow_row("lunis", 16),
    "pillow_nova_22": _pillow_row("nova", 22),
    "pillow_lunis_22": _pillow_row("lunis", 22),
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


def normalize_sku(sku: str) -> str:
    """Lowercase and drop surrounding or internal whitespace."""
    return "".join(str(sku or "").split()).lower()


def canonical_sku(sku: str) -> str:
    text = normalize_sku(sku)
    return PILLOW_SKU_ALIASES.get(text, text)


def _quote(requested: str, key: str, row: dict) -> dict:
    return {
        "sku": key,
        "requested_sku": requested,
        "price_cents": int(row["price_cents"]),
        "title": str(row.get("title") or key),
        "printful_variant_id": row.get("printful_variant_id"),
    }


def catalog_quote(sku: str) -> dict | None:
    """Return the purchasable catalog row, resolving 16 inch aliases.

    None means this module does not price the SKU, so checkout keeps the
    existing server quote for clothing and the other physical items.
    Every plushie_* SKU is rejected, including ones that are not listed.
    Every pillow_* SKU that is not one of the six sized SKUs, or a 16 inch
    alias, is rejected.
    """
    requested = normalize_sku(sku)
    if not requested:
        return None
    if requested.startswith("plushie_"):
        raise MerchNotPurchasable(requested)
    key = PILLOW_SKU_ALIASES.get(requested, requested)
    if requested.startswith("pillow_") or key.startswith("pillow_"):
        row = MERCH_CATALOG.get(key)
        if row is None or not row.get("purchasable"):
            raise MerchNotPurchasable(requested)
        return _quote(requested, key, row)
    row = MERCH_CATALOG.get(key)
    if row is None:
        return None
    if not row.get("purchasable"):
        raise MerchNotPurchasable(key)
    return _quote(requested, key, row)


def purchasable_skus() -> tuple[str, ...]:
    return tuple(
        sku for sku, row in MERCH_CATALOG.items() if row.get("purchasable")
    )
