# Pending review

Nothing in this directory is a deployment instruction. Leave these files outside `supabase/migrations`. No checkout, order submission, automatic confirmation or catalog activation is authorized by the fixtures.

## Night Studio institutional quote requests

`20261221180000_b2b_quote_requests.sql` creates `public.b2b_quote_requests` for `POST /api/b2b/quote-request`. The Flask server inserts with the service role after recomputing the quote. Row level security is enabled and forced. `anon` and `authenticated` have no grants, so clients cannot read or write leads. Apply this file only with Eric's approval. Until it is applied, the quote-request route returns `storage_unavailable` instead of writing anywhere else. Admin email stays off unless `B2B_NOTIFY_ENABLED` is set.

## Physical merchandise

`20261216110000_merch_catalog_reconciliation.sql` supersedes the older pillow proposal. The new transaction only deactivates the seven named legacy plushie SKUs, inserts missing Nova and Lunis pillows and adds the missing lantern keychain. All inserts are inactive. It preserves reviewed records on rerun and aborts on conflicting names, prices or policy. It does not replace either pricing function or create any Printful maps.

The server converts the two legacy pillow aliases to their 16-inch SKUs before it calls `nova_create_merch_checkout_order`. The existing function can reserve orders for exact active catalog SKUs, retain the supplied server-side metadata and price a single unit through `nova_merch_quote_for_user`. No raw alias is required in `merch_catalog`. Before any staging work, compare those definitions, the schema, grants, triggers and intended reward policy against the target environment.

| Proposed item | Unit cents | Minimum cash cents | Initial state |
| --- | ---: | ---: | --- |
| Nova or Lunis pillow, 10 inch | 5500 | 4125 | Inactive |
| Nova or Lunis pillow, 16 inch | 5900 | 4425 | Inactive |
| Nova or Lunis pillow, 22 inch | 6900 | 5175 | Inactive |
| Glowing Nova Lantern Keychain | 3999 | 3000 | Inactive, manual inventory unconfirmed |

The minimum cash amount is 75% rounded up to a whole cent. The current policy uses two reward points per cent and a 2500 basis point cap on merchandise discounts. Shipping and tax remain separate.

The [variant review guide](MERCH_VARIANTS.md) describes the separate inactive color and design proposal and the disposable SQL test. Its mapping table prerequisite remains necessary for printed items. All five manual choices, including the original keychain and the lantern, require a separate stock and packing review and explicit JSON boolean `metadata.nova_manual_ready` on the exact active catalog row. Manual items never borrow a Printful map.

## Offline readiness check

Run these from the repository root with server dependencies installed. The first command checks the two inactive worksheets against an empty catalog. A nonzero exit is expected. The second accepts two local JSON arrays of catalog and mapping rows. Supply only merchandise data and keep those exports out of version control.

```sh
python3 -B server/merch_readiness.py
python3 -B server/merch_readiness.py --catalog-json catalog.json --mappings-json mappings.json --details
PYTHONPATH=server python3 -B -m unittest discover -s server/tests -p 'test_merch*.py'
PYTHONPATH=server python3 -B -m unittest discover -s server/tests -p 'test_printful*.py'
```

Use the catalog columns `sku, title, category, active, currency, unit_price_cents, requires_size, reward_eligible, reward_points_per_cent, max_reward_discount_bps, min_cash_cents, metadata` and mapping columns `sku, option, active, printful_variant_id, printful_files`. A check returns 1 for any blocked selection, active plushie or separate pillow alias row. It reports local row consistency only. It cannot verify supplier stock, print rights, file contents, delivery, payment settings, callback configuration, service permissions or owner approval.

Printed orders require an exact active mapping, valid file references, fulfillment enabled and configured API and webhook credentials. A reference blank ID in a worksheet can reject a mismatch. The worksheet can never enable an item. The API compares the stored quote against the selection before opening Stripe and fingerprints the selected blank and file references. A change during payment routes a paid order to review. File references must point at immutable approved content because unchanged URLs cannot reveal a changed file.

## Superseded reference

Do not apply `20261213203000_merch_pillow_checkout_prices.sql`. Its staging RPC survives only as an isolated test fixture. That proposal would enable pillows, overwrite existing terms, alter security behavior and deactivate an entire category or SKU pattern (lines 72-76). Its lowercasing and lookups (lines 109 and 144) also differ from exact database matching. The current server handles normalization without changing the live RPCs.
