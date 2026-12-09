# Build 106 staging status

Source: 2de5600e8141201e51e638a4e48caa14664c844a plus PR #34 test-only commit a908fc64bc0c586f326695152726fd6c2631da7d. This isolated branch changes tests and documentation only. No app or server behavior was changed.

## Ask Nova
scripts/test-account-ai-consent-browser.py exercises app/(tabs)/ask.tsx and /api/ask. It is not testing a separate tutoring feature. EXPO_PUBLIC_ISOLATED_PREVIEW=true short-circuits this same Ask surface before its regular consent check.

The regular consent regression remains the default. It now checks disclosure dismissal and explicit withdrawal before opt-in, asserting zero POST /api/ask attempts. QA_EXPECT_ISOLATED_PREVIEW=true checks the preview-disabled message and zero tutoring requests without accepting permission. Run each against a separately exported bundle with the matching build setting. All fixture traffic is intercepted; these are not hosted integration receipts.

New assertions have NOT been executed: the coding environment disconnected. Do not mark them green or replace the regular test with the preview test.

## Hosted staging
Render nova106-wallet-staging (srv-dc9jjovlk1mc73bqhtug) deploy dep-dcaed3rrjlhs739mr79g is live at source 2de5600. SUPABASE_SERVICE_ROLE_KEY exists. Logs report Supabase configuration present, no Stripe secret, no OpenAI key, and no notification configuration. Secret presence alone does not prove correct project binding.

Supabase nova-collector-staging is gouhhltupxaycuysdtrw. Before this task it had wallet phase 1–3, private owner-scoped Journal policies, no Journal mutation cursors, no Daily Quest claims, no quiz bank rows, no Night Studio reward function, and no quiz Island XP wrapper.

Confirmed applied: journal_mutation_cursors, migration version 20261206211612. Later identity-migration calls were interrupted as the tool runtime was replaced; subsequent migration listings still did not show identity or downstream migrations. Recheck migration history before continuing. Do not replay phase 3 after XP wrapping.

No hosted synthetic-account reward, redemption, quiz XP, consent, or Stripe checkout check passed in this task. The wallet /health request timed out while the free service was waking; logs subsequently showed startup. Retry from a connected environment.

Continue the original runbook order: missing Journal identity and conditional writes; Daily Quests; full verified quiz bank; verified coin redemption then catalog; Night Studio; staging-only quiz Island XP last. The wallet prerequisites already exist; do not reset them.

Keep physical checkout closed on this shared staging project. Real Stripe checkout requires the separate approved merch-capable sandbox, test key and matching webhook secret, isolated origin, SQL contracts and notification sink described in the runbook. None was provisioned or enabled here.

## Build and Apple
Do not submit c3716166-473c-403b-a7c0-a54d63190114: live-backend build.
No new EAS build was started. No charge or submission occurred.
App Store Connect opened at its login page; 106 availability, Apple processing and NT Nova Testing assignment are unverified. The browser connection then became unavailable.
No production service, database, shared EAS environment or app behavior was changed.
After all hosted gates pass, verify Apple 106 availability and build cost, use a separate store-distribution staging profile, inspect the built binary's source/version/endpoints, and submit its exact verified ID only to NT Nova Testing.

## Internal test note to attach after upload
Test Night Studio lessons and their separate Journal notes, Share/Print/PDF, once-only 8-coin rewards after retries, Daily Quest rewards, Shop coin redemption and quiz Island XP after reopening. Exercise Discover's Lighting Lab, keyboard and guitar, Journal editing and Adventure resume. On iPhone, report whether build 105's crashes recur, with last screen, time, iOS/device and crash report. Crash fix remains unconfirmed.
