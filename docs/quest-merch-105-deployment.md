# Daily Quest and physical merchandise fix

This branch descends from `release/testflight-105` and retains PR #29 unchanged. It adds authenticated, server-graded quiz progress and atomic Daily Quest credits to the existing Nova Coins wallet. Guest quizzes remain local. A registered client no longer supplies correctness or reward amounts. The existing quiz screen, study history, Focus Practice and certificate hooks remain; this patch does not enable previously unavailable signed-in Island XP writes.

## Database and backend deployment

No hosted SQL or payment settings were changed during development. For the existing production-shaped wallet, the reviewed order is:

1. Apply `scripts/daily-quest-existing-wallet.sql`. It preserves existing transactions, balances and purchases, adds an idempotency key, blocks direct client financial writes and retires the client-asserted quiz reward overload. It preserves safe profile edits and service writers. **Do not run staging phases 1/2 over existing production tables.** Older app versions cannot continue their unverified financial mutations after this cutover.
2. On a database without the verified quiz tables, apply `scripts/staging-wallet-hardening-phase3.sql` once. It creates the private, server-graded attempts/questions/credit receipts. Existing collector staging already has this phase.
3. Apply `scripts/staging-daily-quests.sql` once. This also updates existing verified-quiz resume results to include the score.
4. Apply `scripts/verified-quiz-bank.sql`, generated from the shipped 203 official topics and 4,060 questions. Question keys are private to the server role.
5. Deploy this backend with `NOVA_WALLET_SUPABASE_URL` matching its exact `SUPABASE_URL`, `NOVA_VERIFIED_QUIZ_ENABLED=true`, and `NOVA_DAILY_QUESTS_ENABLED=true`. The default remains the isolated staging host; a copied flag cannot activate another project. Keep service credentials server-side.
6. Build the iOS client with matching Supabase and `EXPO_PUBLIC_BACKEND_URL` configuration and the next unused build number. Build 105 cannot acquire this client code without a new authorized build/update. Verify the signed artifact on an iPhone before wider release.

## Merchandise

The release source defaults to `https://nove-tutoring-backend.onrender.com`. Read-only `/health` and `/api/merch/config` requests succeeded. The deployed response reports Stripe, webhook, notifications, database and route registration ready, but `checkout_enabled=false` and `app_checkout_enabled=false`. Thus the first failing client check is the backend checkout gate. The old response does not distinguish `MERCH_CHECKOUT_ENABLED` from an invalid callback origin. The new response exposes separate non-secret `checkout_requested` and `public_origin` booleans to distinguish them.

The source fix also handles Stripe SDK objects correctly. Previously a valid signed event's metadata could become an empty mapping, leading to HTTP 200 without marking the order paid. The handler now uses the SDK's `to_dict()` contract and rejects events from the wrong Stripe mode. The client uses its configured HTTPS/loopback test backend instead of insisting on the production URL. The collector staging checkout guard stays closed. Browsing and existing Apple digital IAP remain unchanged; physical merchandise requires a regular signed-in account.

Before enabling live merchandise: deploy the patch to an isolated backend with the existing merchandise SQL contracts, Nova Stripe **test** credentials and test webhook secret, safe notification sinks and a valid HTTPS `MERCH_PUBLIC_ORIGIN`. Enable `MERCH_CHECKOUT_ENABLED=true` only there. Complete an actual Stripe sandbox session and signed webhook, confirming one paid order and no real notification or fulfillment. The connected Stripe account in this session was Sventography Studios **live**, so no external Stripe session was created. Collector staging had no merchandise SQL contracts; the production database's function signatures were inspected read-only, without customer records.

The isolated test uses the real Stripe SDK signature verifier with synthetic Session/RPC providers: $8.50 item + $6.95 shipping + $0.75 tax = $16.20, pending to paid once, repeated webhook unchanged. This validates the application contract, not an external Stripe order. Bad signatures, mismatched modes and wrong totals are rejected.

## Pillow sandbox

`server/tests/test_merch_pillow_sandbox.py` runs one Nova 16 inch pillow order the same way: catalog price $59.00, flat shipping $6.95, synthetic tax $0.75, a signed Stripe test-mode webhook (`livemode: false`), and a replay that does not pay twice. The session, database, Resend, and Printful calls are synthetic. A client-supplied amount is rejected. If the order quote disagrees with `server/merch_catalog.py`, checkout cancels the order and does not open Stripe. Plushie SKUs stay not purchasable.

The six catalog amounts are the live Stripe amounts: 5500, 5900, and 6900 cents. `pillow_nova` and `pillow_lunis` alias the 16 inch SKUs. Live price ids in `server/prices.json` are not sent to Stripe test mode.

`supabase/pending-review/20261213203000_merch_pillow_checkout_prices.sql` is not a migration. It sits outside `supabase/migrations` so a Supabase GitHub integration or `supabase db push` will not apply it. Diff it against the live `nova_create_merch_checkout_order`, `nova_merch_quote_for_user`, and `merch_catalog` before anyone runs it. Do not turn on `MERCH_CHECKOUT_ENABLED` or any Printful flag.

`scripts/merch-pillow-stripe-sandbox.py` can open one Checkout Session with `STRIPE_SECRET_KEY=sk_test_...`. It refuses `sk_live_` and `rk_live_` keys, uses `price_data` from the server catalog, and does not confirm payment, send email, or call Printful. Do not run it against live keys, and do not change `MERCH_CHECKOUT_ENABLED` from it.

```bash
PYTHONPATH=server python -m pytest server/tests/test_merch_pillow_sandbox.py -q
node scripts/test-shop-pillow.cjs
```

## Reproduction

Use Node 22.23.5 and the locked project dependencies, plus Python `server/requirements.txt`, pytest, psycopg and Playwright for the relevant harnesses.

- `npm run typecheck -- --pretty false`
- `PYTHONPATH=server python -m pytest server/tests -q`
- `node scripts/test-daily-quest-client.cjs` and `node scripts/test-daily-quest-transport.cjs`
- `node scripts/test-daily-quest-existing-wallet.cjs` and `node scripts/test-daily-quests-postgres.cjs`
- `QA_PG_BIN=<postgres-bin-directory> python scripts/test-daily-quest-concurrent-postgres.py`
- `node scripts/test-verified-quiz-client.cjs` and `node scripts/test-verified-quiz-bank.cjs`
- `node scripts/test-merch-checkout.cjs` and `node scripts/test-url-polyfill-resolution.cjs`
- Against an isolated exported app: `QA_EXPORT=<dist> QA_CHROMIUM=<binary> python scripts/test-daily-quest-browser.py` and `python scripts/test-verified-quiz-browser.py` with the same variables.

The PostgreSQL fixture uses ordinary synthetic accounts, not privileged account flags: 37 coins to 187 through server-graded quizzes, then 207 after the first 20-coin quest, and 297 after all quests and bonus. Twelve independent claim connections produce one credit per quest/bonus. Incomplete claims, receipt rollback, lost responses, retries, reopen and peer isolation are covered. The app fixture separately verifies 37 to 57, an interrupted response, and a persisted CLAIMED state after reopening.
