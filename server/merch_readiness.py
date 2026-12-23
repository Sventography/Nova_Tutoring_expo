"""Checks shared by the physical-goods preview, checkout and offline inventory audit.

Prices are the USD list amounts in app/_lib/catalog.ts. Supabase remains
responsible for reservation, discounts and the actual charge. A mismatch
pauses a selection instead of changing either catalog automatically.
"""
from __future__ import annotations

import json
from collections import Counter, defaultdict
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import merch_catalog
import merch_variants
import printful_fulfillment as printful
from phone_models import phone_models

_BASE_CENTS = {
    "tee_nova_glow": 8000, "hoodie_nova": 12000, "beanie_nova": 4500,
    "pajamas": 9000, "pajama_bottoms": 5000, "sweat_bottoms": 7000,
    "hat": 6000, "keychain_nova": 3000, "lantern_keychain": 3999,
    "stationery_set": 4800, "phone_case": 4000,
}
_SEEDS = Path(__file__).resolve().parents[1] / "supabase" / "seeds"
_LOUNGE_SIZES = ("XS", "S", "M", "L", "XL", "2XL")


@dataclass(frozen=True)
class Option:
    sku: str
    size: str | None
    cents: int
    manual: bool = False

    @property
    def variant(self):
        return merch_variants.VARIANTS.get(self.sku)

    @property
    def category(self):
        return "clothing" if self.size and self.sku != "phone_case" else "tangibles"

    @property
    def min_cash(self):
        return self.cents - self.cents // 4

    def fields(self):
        if self.variant:
            return self.variant.fields(self.size)
        return {"nova_sku": self.sku, **({"nova_size": self.size} if self.size else {})}


def options():
    for variant in merch_variants.VARIANTS.values():
        for size in variant.sizes or (None,):
            yield Option(variant.sku, size, _BASE_CENTS[variant.base], variant.base == "keychain_nova")
    for sku in ("pajamas", "pajama_bottoms"):
        for size in _LOUNGE_SIZES:
            yield Option(sku, size, _BASE_CENTS[sku])
    for model in sorted(phone_models()):
        yield Option("phone_case", model, _BASE_CENTS["phone_case"])
    for sku in ("stationery_set", "lantern_keychain"):
        yield Option(sku, None, _BASE_CENTS[sku], sku == "lantern_keychain")
    for sku in merch_catalog.purchasable_skus():
        yield Option(sku, None, merch_catalog.catalog_quote(sku)["price_cents"])


@lru_cache(maxsize=1)
def _choices():
    return {(item.sku, item.size): item for item in options()}


def resolve(sku, size):
    if not isinstance(sku, str) or (size is not None and not isinstance(size, str)):
        raise ValueError("Invalid selection")
    sku = merch_catalog.canonical_sku(sku)
    merch_catalog.catalog_quote(sku)  # Reject all plushies and unsupported pillow names.
    _, size = merch_variants.selection(sku, (size or "").strip() or None)
    item = _choices().get((sku, size))
    if item is None:
        raise ValueError("Unsupported product or option")
    return item


@lru_cache(maxsize=1)
def checked_blanks():
    # These reference IDs can reject a wrong blank. They cannot enable sales.
    checked = {}
    for filename, expected in (("merch_printful_variants.template.json", "verified"),
                               ("merch_color_variants.template.json", "catalog_only")):
        rows = json.loads((_SEEDS / filename).read_text(encoding="utf-8"))["variants"]
        for row in rows:
            if row.get("printful_variant_status") != expected:
                continue
            key = (row["sku"], row["option"] or None)
            variant_id = row["printful_variant_id"]
            if key in checked or type(variant_id) is not int or variant_id <= 0:
                raise ValueError("invalid_reference_blank")
            checked[key] = variant_id
    return checked


def validate_catalog(item, rows):
    if len(rows) != 1 or not isinstance(rows[0], dict):
        raise ValueError("missing_or_ambiguous_catalog_row")
    row = rows[0]
    if row.get("active") is not True or row.get("sku") != item.sku or row.get("category") != item.category:
        raise ValueError("inactive_or_wrong_product")
    if (row.get("currency") != "usd" or type(row.get("unit_price_cents")) is not int
            or row["unit_price_cents"] != item.cents):
        raise ValueError("price_mismatch")
    if (row.get("requires_size") is not (item.category == "clothing")
            or row.get("reward_eligible") is not True or row.get("reward_points_per_cent") != 2
            or row.get("max_reward_discount_bps") != 2500 or row.get("min_cash_cents") != item.min_cash):
        raise ValueError("checkout_policy_mismatch")
    if item.manual:
        metadata = row.get("metadata")
        if not isinstance(metadata, dict) or metadata.get("nova_manual_ready") is not True:
            raise ValueError("manual_stock_unverified")


def validate_mapping(item, rows):
    if item.manual:
        return {}
    row, reason = printful.select_variant(rows, item.size or "")
    if not row:
        raise ValueError(reason)
    if row.get("active") is not True or row.get("sku") != item.sku:
        raise ValueError("inactive_or_wrong_product")
    reference = checked_blanks().get((item.sku, item.size))
    if reference is not None and row.get("printful_variant_id") != reference:
        raise ValueError("blank_mismatch")
    fingerprint = printful.mapping_fingerprint(row)
    if any(other is not row and other.get("active") is True
           and other.get("printful_variant_id") == row["printful_variant_id"] for other in rows):
        raise ValueError("blank_reused_for_different_option")
    return {
        "nova_printful_variant_id": row["printful_variant_id"],
        "nova_print_sha256": fingerprint,
    }


def audit(catalog, mappings):
    """Local row-level checks. Never send files, credentials or orders anywhere."""
    by_sku = defaultdict(list)
    by_product = defaultdict(list)
    active_plushies = []
    for row in catalog:
        sku = merch_catalog.normalize_sku(row["sku"])
        by_sku[sku].append(row)
        if row.get("active") is True and (sku.startswith("plushie_") or row.get("category") == "plushies"):
            active_plushies.append(sku)
    for row in mappings:
        by_product[merch_catalog.normalize_sku(row["sku"])].append(row)

    issues = Counter()
    blocked = []
    choices = list(options())
    for item in choices:
        reasons = []
        try:
            validate_catalog(item, by_sku[item.sku])
        except ValueError as exc:
            reasons.append(str(exc))
        variant = item.variant
        if variant and variant.requires_mapping and not reasons:
            row = by_sku[item.sku][0]
            fields = row.get("metadata") or {}
            base = by_sku[variant.base]
            if (len(base) != 1 or base[0].get("active") is not True
                    or base[0].get("unit_price_cents") != item.cents or base[0].get("currency") != "usd"
                    or not isinstance(fields, dict) or fields.get("nova_variant_base") != variant.base
                    or row.get("title") != variant.title
                    or fields.get("nova_design") != item.fields().get("nova_design")
                    or fields.get("nova_color") != item.fields().get("nova_color")):
                reasons.append("variant_family_mismatch")
        try:
            validate_mapping(item, by_product[item.sku])
        except ValueError as exc:
            reasons.append(str(exc))
        if reasons:
            issues.update(reasons)
            blocked.append({"sku": item.sku, "option": item.size, "reasons": reasons})

    return {
        "scope": "Offline row checks only. Does not verify RPCs, stock, artwork approval, flags, or services.",
        "options": len(choices),
        "manual_options": sum(o.manual for o in choices),
        "printed_options": sum(not o.manual for o in choices),
        "missing_blank_ids": sum(not r.get("printful_variant_id") for r in mappings),
        "active_plushies": sorted(active_plushies),
        "alias_catalog_rows": sorted(s for s in merch_catalog.PILLOW_SKU_ALIASES if s in by_sku),
        "rows_passing": len(choices) - len(blocked),
        "rows_blocked": len(blocked),
        "reason_counts": dict(issues),
        "details": blocked,
    }


def main():
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog-json", type=Path, help="Local JSON array of merchandise catalog rows")
    parser.add_argument("--mappings-json", type=Path, help="Local JSON array of Printful mappings")
    parser.add_argument("--details", action="store_true", help="Show blocked SKU and size pairs")
    args = parser.parse_args()
    try:
        catalog = json.loads(args.catalog_json.read_text()) if args.catalog_json else []
        if args.mappings_json:
            mappings = json.loads(args.mappings_json.read_text())
        else:
            mappings = []
            for file in ("merch_printful_variants.template.json", "merch_color_variants.template.json"):
                mappings.extend(json.loads((_SEEDS / file).read_text())["variants"])
        for rows in (catalog, mappings):
            if not isinstance(rows, list) or any(
                not isinstance(row, dict) or not isinstance(row.get("sku"), str) for row in rows
            ):
                parser.error("Supply JSON arrays of rows with a string sku.")
        report = audit(catalog, mappings)
    except (OSError, ValueError, KeyError, TypeError, RuntimeError) as exc:
        parser.error(f"Unable to check local catalog or mappings ({type(exc).__name__}).")
    report["catalog_source"] = "local export" if args.catalog_json else "none supplied"
    report["mapping_source"] = "local export" if args.mappings_json else "inactive repository templates"
    if not args.details:
        report.pop("details")
    print(json.dumps(report, indent=2))
    return int(bool(report["rows_blocked"] or report["active_plushies"] or report["alias_catalog_rows"]))


if __name__ == "__main__":
    raise SystemExit(main())
