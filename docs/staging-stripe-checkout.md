# Nova sandbox checkout

This branch completes the isolated staging order and notification contracts. It
does not modify the release branch, the collector client's purchase guard, live
payments, or TestFlight. The staging web harness uses the existing authenticated
merchandise checkout and signed-webhook routes.

## Targets and safeguards

- Render: `nova106-wallet-staging`, `srv-dc9jjovlk1mc73bqhtug`.
- Supabase: `nova-collector-staging`, `gouhhltupxaycuysdtrw` only.
- Stripe sandbox: `acct_1S4Ssh5YeINrnXvU` only. Startup retrieves the account and
  rejects mismatches, live keys, other databases/origins, and email credentials.
- `MERCH_NOTIFICATION_MODE=staging_capture` captures the two messages in private
  `merch_order_notifications` rows. `sent` means captured in this mode, identified
  by `provider=staging_capture` and a `staging_capture:` receipt. No email or
  fulfillment call is made. Defaults preserve normal email delivery.
- Only a disposable Auth user with server-controlled `nova_checkout_sandbox`
  app metadata can use capture checkout. Passwords and access tokens never enter
  source, URLs, logs, or client storage. The token remains in page memory.
- No production customer data or catalog rows were copied. The one seeded item
  is explicitly a sandbox fixture, $8.50 + $6.95 shipping + automatic tax.
- Existing Nova Coins/profiles/quiz transactions remain unchanged. Legacy
  merchandise reservation structures are present solely for server-contract
  compatibility; no reward earning triggers or client minting RPCs are added.

## Database rollout

Apply `scripts/staging-only/20261207063526_staging_merch_checkout.sql` to the exact
staging project only. It is deliberately outside the normal migration chain.
It rejects a database with an existing merch order table and creates only six
new tables plus service-only RPCs. All tables have RLS; anon/authenticated roles
have no grants. RPCs are SECURITY INVOKER and executable only by service_role.

The contracts were reconstructed from read-only schema/function definitions,
without customer records. The staging copy qualifies ambiguous notification
attempt and reservation-debit expressions discovered by PostgreSQL regression
tests. No corresponding production function was edited.

## Backend rollout

Deploy this isolated branch to the staging service. Preserve existing service
variables, including its sandbox `STRIPE_SECRET_KEY`, webhook secret and isolated
Supabase credentials. Add `MERCH_NOTIFICATION_MODE=staging_capture`, a generated
32+ character `MERCH_STAGING_TEST_PASSWORD`, and enable
`MERCH_CHECKOUT_ENABLED=true` only after schema verification. Keep Resend absent.
The fixture initializer uses Auth's admin create-user route with email_confirm,
so no verification email is sent. Restarts verify the existing fixture password
and metadata rather than resetting an existing user's credential.

Open `/staging-checkout`, sign in using the disposable test password, and start
the fixture order. Complete Stripe checkout using test card details. Verify the
actual Nova order reaches paid, with exactly two captured notifications; resend
the same Stripe event and verify no duplicate order capture, debit or message.
The earlier metadata-free Stripe CLI event returning ignored=true is only
transport evidence and must not be counted as order settlement.

## Verification and rollback

Run `PYTHONPATH=server python -m pytest server/tests -q`. For database regression,
install `@electric-sql/pglite` in a disposable directory, run
`scripts/test-staging-merch-postgres.mjs` there, and pass the SQL path. This tests
settlement replay, reservation debit, cancellation, frozen notification payloads,
leases, and anon/authenticated denial. It serializes queries and is not a claim
of multi-process PostgreSQL concurrency testing.

If deployment or provider checks fail, keep `MERCH_CHECKOUT_ENABLED=false`.
Rollback by disabling that flag, restoring the staging service's original
release branch and prior deployment, and removing capture-mode settings from
the rollback deployment. Leave additive staging tables/receipts intact for
review; no destructive rollback is required.

The existing `test-staging-checkout-closed.cjs` fails its obsolete buyWithCoins
source-pattern assertion on the unchanged base. No client files were modified.
Hosted order settlement and notification receipt evidence must be recorded in
coordination issue #11 after deployment.
