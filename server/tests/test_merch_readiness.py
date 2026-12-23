"""No provider or database access. All activated rows are synthetic."""
import io
import json
import re
import unittest
from contextlib import redirect_stdout
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

import merch_catalog
import merch_readiness as readiness


class ReadinessTests(unittest.TestCase):
    def setUp(self):
        self.options = list(readiness.options())
        self.catalog = {}
        self.mappings = []
        for index, item in enumerate(self.options):
            data = {}
            if item.manual:
                data["nova_manual_ready"] = True
            if item.variant:
                data.update(nova_variant_base=item.variant.base, **item.fields())
            self.catalog[item.sku] = {
                "sku": item.sku, "title": item.variant.title if item.variant else item.sku,
                "category": item.category, "active": True, "currency": "usd", "unit_price_cents": item.cents,
                "reward_eligible": True, "reward_points_per_cent": 2, "max_reward_discount_bps": 2500,
                "min_cash_cents": item.min_cash, "requires_size": item.category == "clothing", "metadata": data,
            }
            if not item.manual:
                self.mappings.append({
                    "sku": item.sku, "option": item.size or "", "active": True,
                    "printful_variant_id": readiness.checked_blanks().get((item.sku, item.size), 9000000 + index),
                    "printful_files": [{"id": 9000000}],
                })

    def test_list_amounts_match_shop(self):
        app = (Path(__file__).resolve().parents[2] / "app/_lib/catalog.ts").read_text()
        rows = re.findall(r'id: "(\w+)",\s*title: "[^"]+",\s*category: "(clothing|tangibles)",\s*priceUSD: ([\d.]+)', app)
        prices = {sku: (int(Decimal(cents) * 100), group) for sku, group, cents in rows}
        pillows = {int(size): int(cents) * 100 for size, cents in re.findall(r'inches: (\d+), priceUSD: (\d+)', app)}
        for item in self.options:
            if item.sku.startswith("pillow_"):
                self.assertEqual(item.cents, pillows[int(item.sku.rsplit("_", 1)[1])])
            else:
                self.assertEqual((item.cents, item.category), prices[item.variant.base if item.variant else item.sku])

    def test_repository_templates_are_never_readiness_approval(self):
        with patch("sys.argv", ["merch_readiness.py"]), redirect_stdout(io.StringIO()) as output:
            self.assertEqual(readiness.main(), 1)
        report = json.loads(output.getvalue())
        self.assertEqual(report["rows_passing"], 0)
        self.assertEqual(report["rows_blocked"], 141)
        self.assertEqual(report["printed_options"], 136)
        self.assertEqual(report["manual_options"], 5)
        self.assertNotIn("printful_files", output.getvalue())

    def test_audit_surfaces_stock_policy_blank_and_alias_conflicts(self):
        rows = list(self.catalog.values())
        self.assertEqual(readiness.audit(rows, self.mappings)["rows_passing"], 141)
        rows.extend({"sku": sku, "active": True} for sku in merch_catalog.PLUSHIE_SKUS)
        rows.append({"sku": "pillow_lunis", "active": True})
        self.catalog["lantern_keychain"]["metadata"]["nova_manual_ready"] = "true"
        self.catalog["keychain_nova"]["min_cash_cents"] = 0
        self.catalog["pillow_nova_10"]["unit_price_cents"] = 5900
        self.catalog["keychain_logo"]["metadata"]["nova_design"] = "Original"
        next(r for r in self.mappings if r["sku"] == "pillow_lunis_10")["printful_variant_id"] = 19123
        report = readiness.audit(rows, self.mappings)
        self.assertEqual(report["active_plushies"], sorted(merch_catalog.PLUSHIE_SKUS))
        self.assertEqual(report["alias_catalog_rows"], ["pillow_lunis"])
        for reason in ("manual_stock_unverified", "checkout_policy_mismatch", "price_mismatch",
                       "variant_family_mismatch", "blank_mismatch"):
            self.assertIn(reason, report["reason_counts"])

    def test_catalog_color_reference_rejects_another_size_without_enabling_sales(self):
        item = readiness.resolve("hoodie_nova_navy", "M")
        actual = next(r for r in self.mappings if r["sku"] == item.sku and r["option"] == "M")
        self.assertEqual(actual["printful_variant_id"], 5595)
        with self.assertRaisesRegex(ValueError, "blank_mismatch"):
            readiness.validate_mapping(item, [{**actual, "printful_variant_id": 5594}])
        with self.assertRaises(ValueError):
            readiness.validate_mapping(item, [{**actual, "active": False}])

    def test_invalid_files_and_ambiguous_blanks_fail_closed(self):
        item = readiness.resolve("pajamas", "S")
        row = next(r for r in self.mappings if r["sku"] == item.sku and r["option"] == item.size)
        for files in ([], [{"id": True}], [{"id": 0}], [{"id": 1}, None], [{"product_template_id": -1}],
                      [{"url": "https://REPLACE_WITH_PUBLIC_DESIGN_FILE/art.png"}],
                      [{"url": "https://www.example.com/art.png"}], [{"url": "https://art.invalid/x"}],
                      [{"id": 1, "product_template_id": 2}], [{"id": 1}, {"product_template_id": 2}]):
            with self.assertRaises(ValueError):
                readiness.validate_mapping(item, [{**row, "printful_files": files}])
        with self.assertRaisesRegex(ValueError, "blank_reused"):
            readiness.validate_mapping(item, [row, {**row, "option": "M"}])
        with self.assertRaisesRegex(ValueError, "ambiguous_option"):
            readiness.validate_mapping(item, [row, {**row, "option": " s "}])


if __name__ == "__main__":
    unittest.main()
