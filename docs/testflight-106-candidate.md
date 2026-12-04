# Nova Tutoring 2.0.0 (106) · internal TestFlight candidate

## Provenance

Build 105 base: `2aaf98c37b1834747fafc4572ab2683d5c154361`. PRs #29–31 are included through `6fa5d2069d53de70d3b457feb21326f79200634b`. The next two commits apply the original `night-studio-106.patch`. All 37 benches and 111 lessons are included. The QA source patch and its detached commit could not be recovered from the earlier checkout or evidence archive. This branch implements the four required QA behaviors directly.

## Isolated backend setup

Use synthetic tester accounts and an isolated Supabase project. Confirm the schema, project identity, and server URL before any connection. No hosted SQL, payment settings, or deployment were changed during this work.

1. Start from the project's reviewed baseline. Apply the private Journal notes, mutation cursors, mutation identity and conditional write migrations in timestamp order if absent. Check owner RLS.
2. For a disposable database with no existing wallet, use the staging wallet prerequisites in order. For an existing wallet schema, inspect it and use the additive `scripts/daily-quest-existing-wallet.sql` adapter where appropriate. Never run staging wallet reset scripts over an existing production wallet.
3. Apply verified quiz phase 3 if absent, then `staging-daily-quests.sql` and `verified-quiz-bank.sql`. Avoid replaying phase 3 or the quests migration after the XP wrapper is installed, since it wraps those finalized RPC signatures.
4. Apply `verified-coin-redemption.sql`, then `verified-coin-redemption-catalog.sql`. Apply `verified-night-studio.sql` after the Journal and wallet. Night Studio reuses the Journal's stable note ID and grades recall at the authenticated Flask boundary. The SQL operation checks for the account's saved note and fixes the amount at 8 coins, using the wallet transaction's unique event key. This validates recall, not an attestation of the earlier offline interaction. No personal writing is sent to the reward endpoint.
5. On isolated staging only, apply `verified-quiz-island-xp.sql` last. It blocks direct client XP changes and adds quiz XP to the same transaction as the verified answer. Production needs a separate transition for legacy non-quiz XP writers. Keep this migration out of production until that is complete.
6. Point Flask's `SUPABASE_URL` and exact `NOVA_WALLET_SUPABASE_URL` allowlist at the same isolated project. Set `NOVA_VERIFIED_QUIZ_ENABLED`, `NOVA_DAILY_QUESTS_ENABLED`, `NOVA_VERIFIED_COIN_SHOP_ENABLED`, and `NOVA_NIGHT_STUDIO_REWARDS_ENABLED` to `true` only there. The client needs the matching `EXPO_PUBLIC_SUPABASE_URL`, public anon/publishable key, and isolated HTTPS `EXPO_PUBLIC_BACKEND_URL`. Keep the Supabase service key server-side.
7. The shared collector staging project keeps physical checkout closed. For actual Stripe sandbox verification, use a separate approved isolated merch-capable backend with the existing merchandise SQL contracts, Stripe **test** credentials, matching test webhook signing secret, an isolated HTTPS `MERCH_PUBLIC_ORIGIN`, and a test notification sink. Enable `MERCH_CHECKOUT_ENABLED` only in that sandbox after verifying its mode. The local signed-webhook test uses synthetic Stripe session and DB providers. It is not an external sandbox receipt.

Owner-scoped Night Studio and Adventure progress use device storage. The old device-wide Night Studio state is left unattributed to avoid copying it into another account. Guest lessons save a local Journal note without an account wallet reward. A signed-in claim that loses its response stays pending until a verified applied or duplicate receipt. Retrying never recreates a deliberately deleted note.

## Build and internal distribution gates

Confirm isolated hosted reward/Shop behavior, a real Stripe sandbox webhook, and that 106 has not already been uploaded. Inspect the build 105 TestFlight crash feedback for an actionable signature. No matching .ips or dSYM was available in this workspace. A native crash is not considered fixed.

On the authorized EAS machine, use Node 22.23.5 and sign in. Verify the production **build profile** resolves the approved isolated test environment before building. An EAS profile name never authorizes using production data. Do not change a shared environment used by another release. Stop if 106 is already occupied, signing would change credentials unexpectedly, or the profile resolves a live backend.

```sh
git status --short
git rev-parse HEAD HEAD^{tree}
eas whoami
eas build --platform ios --profile production --wait
eas build:view FINISHED_106_BUILD_ID --json
eas submit --platform ios --profile testflight --id FINISHED_106_BUILD_ID --groups "NT Nova Testing" --wait
```

Substitute only the exact finished build ID whose Git revision, version, build number and bundle ID match the candidate. In App Store Connect, verify **2.0.0 (106)** is processed and visible to **NT Nova Testing**. Use TestFlight only. Do not send it to public App Review.

## What to Test · NT Nova Testing

- Discover → Night Studio. Pick three benches and finish a lesson. Open its separate Journal note and try Share, Print and PDF. Confirm one 8-coin reward, even after retrying or reopening. Switch accounts and confirm progress stays separate.
- In Journal, save while typing, dismiss the keyboard, then toggle a checklist next to a bullet and plain text. Open an Adventure, leave partway, and reopen it. Check Back and tab navigation.
- Finish a verified quiz and check Island XP after reopening the 3D Island. Claim a Daily Quest, redeem one virtual item and confirm one change to each balance. Try Lighting Lab, keyboard and guitar.
- Run physical checkout only with the approved Stripe test account. If the app closes unexpectedly, record the last screen, exact time and device/iOS, and attach the TestFlight crash report if present.
