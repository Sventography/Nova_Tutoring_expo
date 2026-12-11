# Daily Quest, Coins & Shop retry correction

Base: `release/107` at `426c3b53d6657aba4a12b7a702143029469b9b9a`, tree `4dd11753e197084700db8b1c503134d205890c1a`.
Code/test commit: `d8488ef9128313ba2b940394a71f9f18a954e5df`, tree `b2e01d9749af4875b88c863acfb9125846ac3548`.
Local branch: `fix/reward-shop-retry-20261210`.

The base is the latest inspected release candidate source, including build-number 109 changes. This does not establish native artifact identity or full release verification. No release branch, prototype, remote code, hosted database/configuration, payment provider, fulfillment, build or deployment changed.

## Confirmed defects and changes

1. Guest Daily Quest/bonus claims saved a board marker before the separate wallet credit. A process interruption could lose an eligible reward. A committed wallet write with a lost acknowledgment caused the catch path to undo the marker; restart/retry paid again. Actual provider reproduction: **37 → 57 → 77**, expected **57**.
2. Guest daily login credited coins before its separate daily marker. Interrupting that marker and restarting paid again: **37 → 42 → 47**, expected **42**.
3. A signed-in quest claim queued behind another request could send the old token after an account switch. Reproduction recorded **one old-account claim request**, expected **zero**.

Guest balances now commit their reward receipts in the same existing canonical wallet record under the existing storage lock. Quest display markers save afterward and can be recovered through retry. Up to four quest IDs are kept for the latest rewarded day; delayed earlier-day callbacks cannot replace them. Daily login count/date also commit with the balance; the prior marker/count is read for compatibility and the seventh check-in still pays 20 instead of 5. Existing wallet balance, discovery, quiz, certificate and achievement data are preserved. The sign-out reset guard remains respected.

Queued server requests check both owner and token before transport and after the reply. Stale status failures cannot mark the next account offline. Signed-in credits remain server-owned; these changes do not add a local signed-in grant.

## Results by money/reward path

| Path | Evidence in this patch review | Limits |
| --- | --- | --- |
| Guest Daily Quest and all-quests bonus | Actual Coins/DailyQuests providers: double tap, failure before commit, committed write with lost acknowledgment, restart, failed board save/retry; one credit. Bounded receipts, rollover, stale-day rejection, malformed receipt rejection and historical wallet fields checked. | Deterministic JS storage/hooks, not native AsyncStorage crash testing. |
| Guest daily login | Actual hook regression plus wallet helper: interruption, lost acknowledgment/restart, eight concurrent calls, mirror failure, seventh-day bonus, legacy marker/count, clock rollback and session/reset guard. | No physical-device run. |
| Signed-in Daily Quest/bonus | Actual providers against a synthetic server: double tap, dropped reply, retry and restart; 37 → 57 for a quest or 37 → 77 for bonus. Old queued account claim never sent. Disposable PostgreSQL: 12 parallel claim calls, four receipts total, atomic rollback, reconnect/replay and peer isolation. | Hosted Auth/backend/database pairing not tested. |
| Verified quiz coins and XP | Existing client checkpoint test replays a persisted answer after restart: 100 → 105 once. Real PostgreSQL final-answer race: one answered/five duplicates; one 90-XP quiz credit. Starting Island level 1/149 XP becomes level 2/89 XP, including reopen. | Quiz XP only; no broad claim for other XP writers. |
| Night Studio coins | Real PostgreSQL: six concurrent calls yield one applied/five duplicate receipts; 13000 → 13008, replay unchanged, absent note/peer refused. Existing Studio regression passes. | No Studio screen edits or hosted/native claim test. |
| **Coin redemptions** | Actual Shop handler: double tap, committed debit with lost response, fresh handler/guard after restart, then ownership retry: 13000 → 7000 once. Real PostgreSQL: six concurrent buys, one debit/ownership grant; reopened connection returns owned. Server price ceiling and ACLs pass. | Handler uses a synthetic 6000-coin item; PostgreSQL uses its real daily catalog offer (4500 on this run), 13008 → 8508. Neither is a payment. |
| **Apple purchases** | Existing sandbox purchase-policy unit tests accept reviewed Sandbox products and reject wrong account/bundle/environment, revoked/unknown products and malformed quantities. Purchase inventory hydration/pagination and staging closure regressions pass. | **No Apple sandbox transaction, StoreKit dialog, subscription renew/replay, coin-pack delivery or native Restore was executed.** One-time callbacks still remain unverified/pending; policy tests do not prove delivery. |
| **Stripe merchandise** | Existing client fixtures verify repeat-start guard and persisted uncertain handoff across restart. Flask fixture signs a test-mode event using the real Stripe SDK: $8.50 + $6.95 shipping + $0.75 tax = $16.20, one synthetic settlement over webhook replay; bad signature/mode/amount rejected. | **No real Stripe session/payment/order/email/fulfillment created.** DB/session providers synthetic; this is not external sandbox proof. Printful and production wallet migration work stay with PRs #54/#44. |

Disposable PostgreSQL output: initial 37 → 187 after verified quizzes → 207 after first quest → 292 after all quests/bonus. Peer stays 37. Amounts depend on the server day lineup, not client totals.

## Checks and commands

Node **22.24.0**, Python **3.12**, PostgreSQL **17.12**; Python fixtures used psycopg **3.2.10**, OpenAI **3.66.0**, Stripe **17.1.0**. No credentials or customer data needed.

- **17 focused Node suites passed** (listed below).
- `PYTHONPATH=server python3 -m pytest -q server/tests`: **107 passed + 105 subtests**.
- `QA_PG_BIN=<disposable PostgreSQL bin> python3 scripts/test-release106-postgres.py`: PASS.
- `QA_PG_BIN=<disposable PostgreSQL bin> python3 scripts/test-daily-quest-concurrent-postgres.py`: PASS.
- Scoped semantic TypeScript check for `guestWallet.ts` and `guestDailyLogin.ts`: PASS.
- `git diff --check`: PASS.
- **Full `tsc --noEmit`: PASS, zero diagnostics.** Follow-up verification on exact commit `45841087eafaa74a121033bcc8cb4345536613eb`, Node 22.24.0, with a 1792-MB heap completed in 49.76 seconds (maximum RSS 945824 KiB). Earlier attempts were resource failures; this successful run supersedes that blocker. No source or configuration change was needed. Command: `node --max-old-space-size=1792 node_modules/typescript/bin/tsc --noEmit`.
- No web/native export, native build, simulator or physical-phone test was run in this lane.

```bash
for name in guest-login-recovery guest-quest-recovery daily-quest-client \
  daily-quest-transport daily-quest-existing-wallet daily-quests-postgres \
  quiz-wallet-recovery verified-quiz-client verified-quiz-postgres \
  verified-quiz-bank night-studio shop-redemption-handler \
  verified-purchases-provider verified-purchase-pagination merch-checkout \
  staging-checkout-closed shop-plushies; do
  node "scripts/test-$name.cjs" || break
done

npx tsc app/_lib/guestWallet.ts features/rewards/guestDailyLogin.ts \
  --noEmit --skipLibCheck --moduleResolution bundler --module esnext \
  --target es2017 --types react --lib es2020,dom
```

## Follow-up device availability

Phone tests remain **BLOCKED / NOT RUN**, not passed by the TypeScript result. Tool and local-environment inventory found a Linux executor with no exposed native-device connector, no USB bus, no ADB/Android SDK/emulator, no Xcode/xcrun/devicectl/iOS device tooling, and no local Expo connected-device metadata. The available cloud browser does not expose native app control. No compatible installed development client could be reached or verified; this does not establish what is installed on Eric's own phone.

Still required on an accessible compatible client: real AsyncStorage force-quit/relaunch for guest login and quest/bonus; verified quiz → coin/XP persistence; signed-in quest/bonus double taps and post-commit lost-response retry; Shop debit/ownership replay after restart; and A→B account switching while a claim is queued. The exact sequence and expected balances are below. Native Apple Sandbox transaction/Restore and external Stripe sandbox settlement remain separately unverified. No payment, order, fulfillment, build, upload, merge or deployment was performed in this follow-up.

## Exact phone smoke test — prepared, NOT RUN

Use an already compatible Expo 54/RN 0.81.5 development client loading this patch. Do not rebuild or replace TestFlight to run this test. The installed TestFlight binary does not gain this patch. Use only a confirmed isolated HTTPS backend/database and synthetic account, with the required reward SQL/flags already configured by its owner. Do not run against the default/live backend. If no compatible client or isolated service is available, this test is blocked.

1. **Guest login:** start with an empty disposable guest wallet, launch and wait for its balance. Expect **5 coins** from the first login. Force-quit and reopen twice without signing out or resetting guest data. Expect **5**, never 10 or 15. For a fixture with six prior check-ins, the next day's award is **20**, once.
2. **Guest quest:** complete quizzes until the first Daily Quest is eligible. Record balance **B** immediately before claiming and displayed reward **R** (quiz/achievement rewards may already have changed B). Tap Claim rapidly ten times. Expect **B+R**. Force-quit/reopen; it remains claimed with the same balance. Repeat for the all-quests bonus after all three are complete, recording a new B/R.
3. **Signed-in quiz:** use a new-day synthetic account without companion multipliers. Complete one verified 20-question fixture quiz with all answers correct. Expect **150 coins total** for that first eligible perfect quiz and **90 Island XP**; if starting at level 1/149 XP, expect level 2/89 XP. Reopen quiz/Island and verify no repeat credit. Continue verified quizzes if today's quest requires two completions.
4. **Signed-in quest/bonus:** record B/R, tap Claim ten times, force-quit/reopen and expect exactly **B+R** and one server claim receipt. Repeat for bonus. Rejected/incomplete quests must award zero.
5. **Controlled lost reply:** a QA interceptor must allow the isolated server to commit a quest claim, then discard that HTTP response. Expect a confirmation error. Retry, force-quit/reopen, and inspect both balance and per-account/day/quest receipt: **one delta and one receipt**. Repeat for bonus. Airplane mode before a request does not establish this condition; if no interceptor is available, mark this case unverified.
6. **Coin Shop:** provision the synthetic account with **13000 coins**, no Starry ownership, and note the displayed Starry price **P** (6000 ordinarily, 4500 if it is today's server offer). Tap Buy ten times. Expect **13000−P** and one ownership grant. Equip, leave/reopen Shop, force-quit/reopen and verify balance and ownership persist.
7. Repeat step 6 on a fresh fixture account with the interceptor dropping the response **after the debit commits**. Retry the same item after reopening. Expect owned and **13000−P**, never another deduction. Inspect one `coin_shop:<account>:theme:starry` event. An insufficient-balance fixture must get no ownership and no debit.
8. **Account switch:** delay a status request for A; queue its claim, switch to B, release the status response. No queued A claim may be sent; B shows only its own board/balance. This ordering needs a QA interceptor; otherwise mark it unverified.
9. **Apple purchases:** record as **blocked/unverified** until a separate approved Apple Sandbox client/account is available. Do not make a live purchase or treat policy tests as receipt/Restore validation. On the shared closed staging configuration, checkout remaining unavailable is expected.
10. **Stripe merch:** record as **blocked/unverified** until a separate approved sandbox checkout with a test notification sink and fulfillment disabled exists. No real order is required or authorized by this lane. Client/webhook fixtures above are the available evidence.

Record device/iOS, exact patch SHA, backend/database identity, B/R/P, after-restart balance, receipt/event count, and screenshots of errors/ownership. Do not capture bearer tokens or payment credentials.

## Coordination and remaining gates

Issue #11 and current open PRs were reviewed before edits, and START/refinement comments identify these files. Learning lane #5 confirmed it does not edit wallet logic/hooks/SQL; no screen overlap. Startup, Ask, Island, onboarding, Android and separate prototype paths are unchanged. No SQL migration is added or applied.

The pending production wallet/legacy reward eligibility and migration sequencing in PR #44 are not resolved here; legacy achievement/streak RPCs and non-quiz XP writers are not proven eligible/replay-safe by these tests. Signed-in daily login SQL belongs to that pending migration and was not exercised against a hosted target. This patch is reviewable local work, not a release approval or claim that all economic paths are production-ready.
