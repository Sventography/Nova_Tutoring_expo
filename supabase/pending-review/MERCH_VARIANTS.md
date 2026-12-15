# Apparel colors and keychain designs

`20261215150000_merch_color_and_keychain_variants.sql` is an unapplied review proposal. It leaves existing catalog rows, wallet logic, Stripe settings and the live checkout function unchanged. No SKU in the accompanying worksheet is ready for sale.

## Order identity

| Family | Existing SKU and option | Proposed options | Sizes | New choices |
| --- | --- | --- | --- | ---: |
| Nova Hoodie | `hoodie_nova` Black | Navy, Maroon, Sport Grey | S–5XL | 24 |
| Nova Glow Tee | `tee_nova_glow` Black | Navy, Maroon, Sport Grey | XS–5XL | 27 |
| Sweat Bottoms | `sweat_bottoms` Black | Navy, Maroon | S–3XL | 12 |
| Hat | `hat` Black | Navy, Maroon | One size | 2 |
| Nova Beanie | `beanie_nova` Black | Navy, Maroon | One size | 2 |
| Nova Keychain | `keychain_nova` Original | Logo, Lunis, Nova | None | 3 |

New clothing SKUs end in `_navy`, `_maroon` or `_sport_grey`. A maroon medium hoodie uses `hoodie_nova_maroon` and order size `M`. The two one-size products store `One size`. The new keychain SKUs are `keychain_logo`, `keychain_lunis`, and `keychain_nova_charm`, each with a null order size. The lantern stays separate.

The existing physical checkout uses server-priced Stripe sessions. The exact SKU and option identify the order through the shipping workflow. The database stores the selected title, SKU and size alongside trusted `nova_sku`, `nova_color` and `nova_size` or `nova_design` in order metadata. New clothing orders also snapshot the vendor blank as `nova_printful_variant_id`. The fulfillment service checks that value before submission. There is no new mobile IAP catalog or set of live Stripe Price IDs in this proposal.

## Review before staging

1. Compare the actual definitions of `merch_catalog`, `merch_orders`, `merch_printful_variants`, `nova_merch_quote_for_user` and `nova_create_merch_checkout_order` with the pending proposal. The historical checkout RPC in the pillow file is a staging reference. This proposal does not depend on applying that file. Confirm service-role permissions and that no conflicting trigger rewrites the selection.
2. Review base prices and SKU capitalization. The script aborts on absent bases, conflicting normalized names or unexpected USD prices. It seeds 15 inactive catalog rows, inheriting category and reward terms from their bases. A rerun leaves existing rows in place. Price or reward drift subsequently blocks new orders pending review.
3. Use [the color worksheet](../seeds/merch_color_variants.template.json) alongside the original Black worksheet. Vendor product numbers are family references. The exact blank IDs, artwork and inventory are unverified. Each of the 67 proposed clothing combinations needs a matching product, color, size and print placement. Remove unavailable combinations from sales consideration. Confirm cost, stock, design rights, print quality and shipping for each combination. Keep purchase and fulfillment switches off during preparation.
4. In an isolated staging environment, prepare only verified entries for the mapping table. Its columns are `sku`, `option`, `printful_variant_id`, `printful_files` and `active`. Worksheet colors and product references are review fields. Never import the worksheet as-is or reuse a Black blank for another color. A valid ID or file format alone cannot verify that the supplier will produce the intended design.
5. Manual keychains have no Printful map. Each new design requires its own verified stock and packing plan, plus explicit `metadata.nova_manual_ready` set to JSON boolean true on that design's catalog row. Check every design against its owner-facing selection before considering activation.
6. Confirm the service-role RPC `nova_merch_variant_available(p_sku, p_size)` rejects the new choices by default. Readiness requires active base and variant catalog rows, exact pricing and reward parity plus either one unambiguous active map with print files or explicit manual readiness. The order-insert trigger rechecks the selection during reservation. Existing SKUs and later payment events bypass that trigger.
7. Use isolated payment fixtures to compare identical-price selections across cart, title, size, Stripe metadata, stored order and owner notification. Test a stock change before reservation, a mapping change before fulfillment and a duplicated payment callback. Recheck all current goods and account eligibility gates. The existing shop checkout and fulfillment controls still apply.

To withdraw an individual option, mark the affected mapping or design inactive after reviewing any open orders. Keep historical SKUs and snapshots for support, and reconcile paid or pending orders before modifying their supplier maps.

## Reproduce the database test

From the repository root, use a temporary Node installation of PGlite and Python 3. This adds no runtime dependency to the app.

```sh
fixture="$(mktemp -d)"
npm install --prefix "$fixture" --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
NODE_PATH="$fixture/node_modules" node supabase/pending-review/test-merch-variants.cjs
```

The test creates a disposable in-memory PostgreSQL instance with synthetic base catalog rows, mock reward quotes and synthetic vendor IDs. It exercises the repository's pending checkout function, the mapping schema and the new order guard. It compares all proposed SKU titles and sizes with the Python module and checks the original keychain, lantern, phone case, black hoodie, all six pillow sizes and two aliases, disabled plushies, grants, mismatched mappings and reruns. This does not establish live schema parity or provider availability.
