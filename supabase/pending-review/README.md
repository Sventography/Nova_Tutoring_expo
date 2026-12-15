# Pending review

`20261213203000_merch_pillow_checkout_prices.sql` is not in `supabase/migrations`. A Supabase GitHub integration and `supabase db push` only apply files in that migrations directory, so this file stays here until someone reviews it.

Do not run it. Diff it against the live database first:

- `nova_create_merch_checkout_order`
- `nova_merch_quote_for_user`
- `merch_catalog`

The only historical copy of the checkout function is the staging-only script in commit `e0a83ba`, and that commit is not on `release/107`. If the live function has drifted, keep the live rewards, shipping, and grants. This file does not turn on `MERCH_CHECKOUT_ENABLED` or any Printful flag.

## What to check before applying

**Plushie row deactivation (lines 72-76).** The update sets `active = false` on every `plushie_%` SKU and every `merch_catalog` row whose category is `plushies`. That changes live catalog rows. It is not limited to rows this file inserts. Confirm those rows are the coming-soon plushies and that no other product uses that category.

**Lowercase SKU matching (lines 109 and 144).** Line 109 lowercases the incoming SKU and removes whitespace. Line 144 looks up `merch_catalog.sku` with that lowercase value. A mixed-case live SKU will not match, and checkout will reject an item the shop already sells. Compare the live `sku` values before applying.

**75% minimum cash, copied from staging.** `min_cash_cents` is 4125, 4425, and 5175, which is 75% of 5500, 5900, and 6900. That ratio comes from the staging script's 2500 basis-point reward cap. It was not measured from the live `merch_catalog` rows. If the live `min_cash_cents` or `max_reward_discount_bps` differs, keep the live figures.

## Apparel colors and keychain designs

The separate [variant review guide](MERCH_VARIANTS.md) covers the new inactive merchandise rows, exact fulfillment checks, and a disposable test. The proposal leaves the checkout and quote functions in place.
