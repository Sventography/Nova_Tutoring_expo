"""Server-side options for grouped Shop items.

An existing item keeps its original SKU. Additional colors and designs each
have one canonical SKU. Size remains the existing order option. No prices,
vendor IDs or option labels are accepted from the shopper.
"""

from __future__ import annotations

from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Variant:
    sku: str
    base: str
    name: str
    label: str
    sizes: tuple[str, ...]

    @property
    def requires_mapping(self) -> bool:
        return self.sku != self.base

    @property
    def title(self) -> str:
        return f"{self.name} — {self.label}"

    def fields(self, size: str | None) -> dict[str, str]:
        if self.sizes:
            if size not in self.sizes:
                raise ValueError("Unsupported size")
            return {"nova_sku": self.sku, "nova_color": self.label, "nova_size": size}
        if size is not None:
            raise ValueError("Keychains have no size option")
        return {"nova_sku": self.sku, "nova_design": self.label}


# Match app/constants/sizes.ts. The order RPC owns the price and rewards.
_HOODIE = ("S", "M", "L", "XL", "2XL", "3XL")
_APPAREL = {
    "hoodie_nova": ("Nova Hoodie", _HOODIE),
    "tee_nova_glow": ("Nova Glow Tee", ("XS", *_HOODIE)),
    "beanie_nova": ("Nova Beanie", ("One size",)),
    "hat": ("Hat", ("One size",)),
    "sweat_bottoms": ("Sweatpants", _HOODIE),
}
_KEYCHAINS = {
    "keychain_nova": "Original",
    "keychain_logo": "Logo",
    "keychain_lunis": "Lunis",
    "keychain_nova_charm": "Nova",
}
VARIANTS: dict[str, Variant] = {
    sku: Variant(sku, "keychain_nova", "Nova Keychain", label, ())
    for sku, label in _KEYCHAINS.items()
}
for base, (name, sizes) in _APPAREL.items():
    VARIANTS[base] = Variant(base, base, name, "Black", sizes)
    colors = ("Navy", "Maroon")
    if base in ("hoodie_nova", "tee_nova_glow"):
        colors += ("Sport Grey",)
    for color in colors:
        sku = base + "_" + color.lower().replace(" ", "_")
        VARIANTS[sku] = Variant(sku, base, name, color, sizes)

_FAMILIES = tuple(base + "_" for base in _APPAREL) + ("keychain_",)


def selection(sku: str, size: str | None) -> tuple[Variant | None, str | None]:
    """Reject unknown variants without changing the behavior of unrelated SKUs."""
    variant = VARIANTS.get(sku)
    if not variant:
        if sku.startswith(_FAMILIES):
            raise ValueError("Unknown merchandise option")
        return None, size
    if not variant.requires_mapping and not size and variant.sizes == ("One size",):
        size = "One size"  # Older clients omitted the only possible choice.
    variant.fields(size)
    return variant, size


def matches_order(variant: Variant, size: str | None, order: dict) -> bool:
    """Check the stored selection before exposing any Stripe session."""
    if order.get("sku") != variant.sku or order.get("size") != size:
        return False
    metadata = order.get("metadata")
    if not isinstance(metadata, dict) or not all(
        metadata.get(key) == value for key, value in variant.fields(size).items()
    ):
        return False
    if variant.requires_mapping and variant.sizes:
        # The database trigger freezes the vendor ID with the exact SKU + size.
        frozen = metadata.get("nova_printful_variant_id")
        return type(frozen) is int and frozen > 0
    return True


def verify_payment_selection(order: dict, metadata: dict) -> None:
    """Protect against same-price substitutions, keeping pre-upgrade sessions valid."""
    variant = VARIANTS.get(order.get("sku"))
    stored = order.get("metadata") or {}
    if not (variant and variant.requires_mapping) and not any(
        key in source for source in (stored, metadata) for key in ("nova_color", "nova_design")
    ):
        return
    size = order.get("size")
    # A pending order may predate the 3XL cap. Validate its original size
    # against both snapshots, without opening that size for new checkout.
    if variant and variant.base in ("hoodie_nova", "tee_nova_glow") and size in ("4XL", "5XL"):
        variant = replace(variant, sizes=(*variant.sizes, size))
    if not variant or not matches_order(variant, size, order) or not all(
        metadata.get(key) == value for key, value in variant.fields(size).items()
    ):
        raise RuntimeError("Stripe merchandise selection does not match the original order.")
