# Ask Nova server replay review

This supersedes the client-only replay limitation in the earlier Ask recovery patch. Implementation is isolated on local branch `fix/ask-server-replay-20261211`, based on `e665d4a7bd431980f59aafe1e97291c0cea85f5f`. The release candidate beneath both patches remains `426c3b53d6657aba4a12b7a702143029469b9b9a` (`release/107`, build 109 source). The exported review and mail-patch headers contain the final implementation SHA.

## Outcome and coordination

A timed-out typed question retains a durable client turn UUID. Retry reads its authenticated server receipt. A completed turn returns its original result; an executing or uncertain turn returns Pending. It does not reserve another question or call AI again. A fresh Python worker can recover the result from PostgreSQL without calling AI. Repeated keyed voice transcription and combined voice calls also replay their original results.

Issue #11 and its newest lane handoffs/open PRs were read before editing. Journal, learning, rewards, onboarding and Android work is left on its owners' branches. PR #54 owns server logging/Printful hardening; its regex, error-redaction and Printful code are not edited. Shared overlap is limited to Ask route wrappers, the request body handoff and the per-request provider accessor in `server/server.py`. Existing quota functions, balances, rewards, shared auth and account deletion implementation are unchanged. No independent Work chat internals are assumed visible.

This is a local review/handoff. No remote code push, issue comment, build/export, merge, upload, deployment, environment update, hosted SQL, production account or real provider was used. An existing PostgreSQL binary and fixture credentials were used for disposable database tests only.

## Protocol and implementation

| Concern | Implementation |
| --- | --- |
| Durable identity | Owner + client UUID + stage (`ask`, `transcribe`, `voice`); persisted on the device before network dispatch |
| Retry lookup | `GET /api/ask/turns/<uuid>?stage=ask` with current bearer and disclosure header |
| Initial dispatch | Only a positively identified v1 `new` receipt permits a POST with `X-Nova-Ask-Turn: <uuid>` |
| Concurrent POSTs | PostgreSQL serializes claims; one executor acquires the key and the others receive Pending or the cached result |
| Payload binding | SHA-256 binds text request bytes, or canonical voice attributes plus audio bytes; same-key changes are rejected |
| Successful recovery | Original JSON/status is saved before HTTP delivery, including its quota snapshot; the client does not apply an old replayed usage/memory snapshot over current state |
| Uncertain outcome | No lease expiry, worker restart or timeout can acquire the same turn again; no speculative provider retry |
| SDK retries | Keyed chat, transcription, classifier and memory-summary calls use `max_retries=0` |
| Privacy | Every lookup/POST needs current account eligibility, disclosure and consent revision; no question/audio is sent to a provider by lookup |
| Local restart | The pending typed question and UUID survive remount/module restart; an answer is acknowledged only after local transcript persistence |
| UI duplicate effects | Stable turn-based message IDs; an already displayed answer is not presented again; a recovered replay does not grant Ask XP/companion awards again |
| Compatibility | Old unkeyed binaries retain prior behavior. Updated clients refuse an older or unavailable replay endpoint and never fall back to an unkeyed POST |

The client has no automatic polling or resubmission loop. Send explicitly checks the original pending turn. Editing the question/style creates a new logical turn. Terminal failed results stay terminal for their key; the UI directs the learner to change the question to begin a new attempt. A normal response that is displayed and durably acknowledged can be followed by an intentional new question, including the same wording.

Typed-answer recovery persists across restart. Retrying the currently held voice clip reuses its transcription key, and once a transcription becomes a typed pending question it has the same durable answer recovery. Recovery of an untranscribed native audio file after an OS force-quit is not implemented or claimed: the existing voice UI holds the recording in memory, and the patch does not add a recording library or background uploader.

## Database and privacy review

`supabase/migrations/20261211010000_ask_request_replay.sql` is additive and has **not** been applied to any hosted database. It requires the existing consent/history/atomic-turn migrations. It creates the server-only `nova_ask_replays` table and claim/read/complete/expire RPCs.

- RLS is enabled; public/anon/authenticated have no table access or RPC execution. RPCs accept a server-verified owner, never a body-supplied user identity.
- Consent locking and an execution token bind completion to the one acquired worker. A complete result is immutable. A repeated executor token cannot reacquire a claim after a lost acknowledgement.
- The table stores a fingerprint, operational metadata and a temporary response. It stores no raw audio, bearer token, service credential or separate prompt copy. The response can contain private answer/transcript content.
- Result retention is 24 hours from claim. Reads expire responses lazily. The authorized housekeeping process must call `nova_expire_ask_replays()` to enforce physical payload deletion on inactive receipts; **no hosted scheduler was installed**. This is a rollout prerequisite. Housekeeping erases payloads without deleting keys.
- Clear-history revision changes and consent withdrawal immediately scrub response content and invalidate delayed completion. Old keys remain revoked after regrant. Account deletion cascades the complete receipt.
- The scrub trigger uses `SECURITY DEFINER` with an empty search path and a fixed `OLD.user_id`: a restricted Auth-admin account deletion otherwise lacks direct replay-table privileges. It accepts no callable user arguments. Direct table/RPC access remains denied to app roles. Deletion with a restricted fixture Auth-admin role is tested.
- Content-free key/fingerprint tombstones remain until account deletion. Do not prune/drop/reuse them: doing so could allow a processed request to run again.
- Local intent records are under the existing account-scoped content-cache prefix so account cleanup removes them. Confirmed Ask-history deletion also clears them. Canceled initial persistence removes its new local intent before dispatch.

`supabase/rollback/20261211010000_ask_request_replay_disable.sql` revokes the service's read/claim/complete RPC execution while keeping receipts, scrub triggers and expiry housekeeping. New keyed requests fail closed. It deliberately does not drop the receipt table. The disposable PostgreSQL test executes this rollback and verifies zero further AI dispatches.

## Verification

All provider, authentication and HTTP-service boundaries are synthetic. PostgreSQL and its quota/receipt SQL are real and disposable.

| Check | Result |
| --- | --- |
| Full TypeScript, Node 22.24.0, bounded 768 MB heap | Pass, zero diagnostics |
| Existing backend suite | 107 passed + 105 subtests |
| Real Flask + PostgreSQL concurrent retry | 8 simultaneous duplicate POSTs: 1 provider call; 0 used / 1 reserved while pending, then 1 used / 0 reserved |
| Independent SQL contention | 24 independent connections: exactly 1 acquired executor and 23 pending receipts |
| Fresh Python interpreter | Cached committed answer recovered with 0 provider calls and no usage increment |
| Lost result-write acknowledgement | Saved original answer recovered; no repeated AI call or reservation |
| Result storage unavailable after AI succeeds | Receipt remains pending; repeated retries do not repeat AI or usage |
| Lost claim acknowledgement | No AI dispatch or quota reservation; repeated requests stay pending |
| Voice | Repeated multipart uploads with different boundaries share the canonical receipt; transcription is called once; combined keyed voice consumes one question |
| Payload conflict/privacy | Changed payload rejected; peer account cannot read the receipt; clear/withdraw/regrant invalidate old content and writers |
| Local recovery | Same key across fresh helper modules/remounted Ask, lost reply, pending lookup; no unkeyed downgrade; storage faults fail closed |
| Local SQL/RLS | Shipped migration passes immutable result, duplicate claims, expiry tombstones, clear/regrant and restricted-role deletion checks |
| Existing Ask tests | Consent, offline, deadlines, rapid taps, voice-stage consent withdrawal, memory erasure and account isolation pass |
| Rollback | RPC disable preserves receipts and blocks dispatch |

Commands:

```bash
node --max-old-space-size=768 node_modules/typescript/bin/tsc --noEmit --pretty false
node scripts/test-ask-replay-client.cjs
node scripts/test-ask-replay-sql.cjs
node scripts/test-ask-request-recovery.cjs
node scripts/test-ask-request-deadline.cjs
node scripts/test-ask-chrome.cjs
node scripts/test-ask-experience.cjs
node scripts/test-voice-turn.cjs
node scripts/test-ask-guest-backend.cjs
node scripts/test-ask-memory-erasure.cjs
PYTHONPATH=server python -m pytest server/tests -q
QA_PG_BIN=/path/to/existing/postgresql/bin PYTHONPATH=server python scripts/test-ask-replay-postgres.py
```

The Python environment needs `server/requirements.txt`, pytest and pytest-subtests. The PostgreSQL harness creates its own loopback cluster and tears it down. Never substitute a hosted database URL. The tests themselves create their fixture schema and never read customer rows.

Early integration attempts exposed fixture setup issues (missing historical quota table, numeric binding, service-role readback privileges and a second Flask import context registry). These were corrected in the fixture harness. They are not represented as passing executions. Final logs are in the downloadable review bundle.

## Guarantee and remaining limits

The durable receipt guarantees **at-most-once execution for a keyed stage**, including uncertain failures. Completion can remain unresolved: a worker can die after an external AI call but before recording its result. Such a receipt remains pending and ultimately expires; retries cannot safely regenerate that answer. The original operation may have one allowance reservation or completed charge, but retries do not create another. Operational investigation must not reopen the same key.

Terminal provider failures return their saved error. The same key is never used for another provider attempt. Starting a genuinely new attempt requires a changed question/style or a durably acknowledged prior answer. The server cannot retroactively protect legacy unkeyed clients; those remain a compatibility path and need the paired client update to get replay safety.

No real OpenAI timing/billing observation, full-app browser rendering, hosted schema deployment/housekeeping, iOS/Android hardware, OS force-quit, native audio retention or signed release is claimed. The shared initial consent-hook transport remains unchanged; Ask-attempt waits are locally bounded as in the earlier patch. Source compilation and fixtures do not prove installed TestFlight behavior.

## Authorized future rollout order — instructions only, not executed

1. Recheck issue #11 and the current release head; reconcile the small shared `server/server.py` overlap with its owner. Use the complete patch on the pinned candidate, or the incremental patch only after the exact client patch parent.
2. In an independently authorized isolated staging target, confirm exact API/Supabase identity. Review and apply the additive migration after its prerequisites. Verify table/RPC ACLs, limited Auth-admin deletion and housekeeping; do not copy production data.
3. Deploy the server only when separately authorized, then verify the v1 authenticated lookup/new/pending/complete responses. Configure result expiry housekeeping before enabling this path for real users. This task does not authorize deployment.
4. Only then exercise the paired JS client through an already compatible dev client. Without the migration or endpoint it refuses to dispatch; retain that fail-closed behavior.
5. If disabling the keyed path, use the reviewed rollback while preserving receipt metadata. Rolling the server back to an old endpoint also blocks the paired client at lookup. Forward re-enable requires the exact reviewed grants; do not drop/recreate tombstones.

## Exact phone smoke — NOT RUN

Use an already installed Expo SDK 54 / RN 0.81.5 compatible development client, disposable eligible accounts A/B, an isolated HTTPS API/DB with this schema/server, synthetic AI and a fixture controller that can hold provider execution or drop a completed HTTP response. Existing TestFlight does not contain either local patch. Do not create a binary for this smoke test.

After applying the complete patch to an isolated checkout of the pinned candidate and running `npm ci`, verify the public auth/API inputs select only the isolated fixture environment. Keep Island prototype flags unset. Do not set `EXPO_PUBLIC_ISOLATED_PREVIEW=true`: that deliberately disables online Ask and cannot prove replay. Start only Metro:

```bash
EXPO_NO_DOTENV=1 EXPO_PUBLIC_BACKEND_URL="${NOVA_QA_BACKEND_ORIGIN:?Set the isolated HTTPS fixture API origin}" npx expo start --dev-client --clear
```

1. Under A with consent off, enter `What causes rain?`, tap Send/microphone three times and decline/dismiss consent. Expect zero AI POST/provider calls, no usage and the retained draft. Explicitly opt in.
2. Hold the synthetic provider. Send the same question three times rapidly. Record its turn UUID. Expect one provider invocation, one reservation, and the waiting text. After 45 seconds expect a recoverable timeout. Tap Send three times: expect receipt GETs only, the same UUID, Pending, and still one provider call/reservation.
3. Release the original provider while dropping the original HTTP response. Tap Send. Expect GET recovery of the original answer, one logical message pair, one question used and zero reserved. No second tutoring POST/provider call and no repeated XP/companion award.
4. Repeat with a new question, force-quit after the timeout, reopen A and return to Ask. The pending question must restore. Tap Send: the same UUID must retrieve Pending or the original answer, never another provider call or question charge. Test expired Auth by reauthenticating A before that tap.
5. While pending, switch to B, then A. B must have none of A's draft/answer/receipt. Allow the old HTTP reply to arrive during B's session: no A content/speech. Retry under A only; verify the original UUID and count.
6. Repeat voice using a held transcription result: Retry must check the same transcription receipt, not upload another recording or invoke transcription again. Once words are returned, the answer uses its durable typed key. Withdraw permission between these two stages: no tutoring dispatch. Do not assume a raw recording survives an OS force-quit; that remains outside this implementation.
7. Clear A's tutoring history during an isolated controlled pending server operation, then release it. The old key must be revoked, no cached private response may return and the late completion must not restore content. Repeat withdrawal/regrant; verify B remains unchanged. Test deletion only on a disposable fixture account.
8. Point a separate fixture session at an older/disabled replay endpoint. Send must show a safe-retry error with zero tutoring POST/provider calls. Restore the fixture endpoint and verify recovery with the original key. Exercise Airplane Mode and the existing Check connection control; reconnection alone must not dispatch.
9. In the fixture controller simulate an already acquired worker crash without a saved result. Repeat Retry and restart the app. Expect Pending with unchanged counts, then Expired after controlled receipt expiry. It must never start another AI request. An explicit changed question is a separate logical request.

Capture device/OS/client version, exact source SHA, isolated target identity, turn UUIDs, HTTP stages, provider invocation count and authoritative used/reserved totals. Keep bearer tokens and private content out of the evidence. Actual physical-phone and hosted gates remain open.
