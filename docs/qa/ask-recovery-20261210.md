# Ask Nova recovery patch

Historical client-only report for `e665d4a`. The paired server replay implementation and its new guarantees are reviewed in `ask-server-replay-20261211.md`. The original server replay limitation below describes the earlier patch only.

Local branch: `fix/ask-recovery-20261210`.
Pinned base: `426c3b53d6657aba4a12b7a702143029469b9b9a`, tree `4dd11753e197084700db8b1c503134d205890c1a`, the fetched `release/107` / PR #40 head. The branch name is historical: its current source includes the iOS build 109 changes. This patch does not change a build identifier or the installed TestFlight app.

## Coordination and boundaries

Read issue #11 and its latest comments, plus the open-PR collection, before editing. The latest visible issue handoff was December 7. PR #37's voice Ask and #39's offline-cache changes are inherited by the pinned candidate. Ask remains an historically shared path with #9/#10/#25; this patch preserves their consent, ordinary tutoring, local Archive routing, quota, transcript and deletion contracts. Current open #54 owns server logging/Printful hardening; it is untouched. Separate Island prototypes #57/#58 are untouched, as are the startup and Island performance workstreams described by the owner.

There was no newer active Ask START visible in the fetched coordination comments. Independent Work chat internals are unavailable; absence of a comment is not a lock. This document is the local START/HANDOFF record. No issue comment, remote branch, PR, merge, build, upload, deployment, migration, environment, production account or live provider was changed.

Owned source files: `app/(tabs)/ask.tsx` and new `app/_lib/askRequest.ts`. No shared auth, AiPlan, privacy-hook, connectivity or reward module was edited. Tests and this runbook accompany the patch.

## Implemented behavior

- One synchronous turn gate covers typed Send, microphone preparation/finishing, voice transcription and Retry before the first await. Three rapid voice Retry taps reproduced three transcription POSTs on the base; the same fixture produces one on the patch.
- Consent is checked again after transcription and before the metered tutoring POST. A changed permission retains the words in the composer and sends no tutoring question.
- Consent confirmation waits at most 10 seconds in an Ask attempt. Each transcription/tutoring stage has a 45-second deadline, including reading its response body. Typed/transcription fetches receive abort signals. Aborting also settles the local wait when a transport ignores cancellation.
- Waiting has accessible stage text and an eight-second slow-response message. Failed typed/transcribed questions return to the composer; a failed transcription keeps its existing recording Retry. Reconnect never automatically submits a question or recording.
- Offline Ask offers an explicit **Check connection** action for signed-in users. It probes the existing consent GET, then updates connectivity. This handles native offline state without depending on a browser online event and does not send a question or audio.
- Account changes/unmounts abort active work, clear held recordings/drafts/errors and ignore late replies. Older completion cleanup cannot unlock a newer turn.
- The answer, speech start and usage snapshot are presented before secondary achievement/usage refreshes. A stalled refresh no longer leaves the composer/spinner locked after an answer is visible. Existing XP/reward calls are preserved.
- Transport exception logs omit the raw exception object. Existing server error-code/status logging and privacy disclosure remain intact.

## Evidence

All new screen tests mount the real Ask component with fixture auth, consent, audio, storage and transport. They contact no hosted service.

Passing checks:

```bash
node scripts/test-ask-request-recovery.cjs
node scripts/test-ask-request-recovery.cjs --repeat-only
node scripts/test-ask-request-deadline.cjs
node scripts/test-ask-chrome.cjs
node scripts/test-ask-experience.cjs
node scripts/test-voice-turn.cjs
node scripts/test-ask-memory-erasure.cjs
node scripts/test-ask-guest-backend.cjs
node --max-old-space-size=768 node_modules/typescript/bin/tsc --noEmit --pretty false
PYTHONPATH=server python3 -m unittest discover -s server/tests -p 'test_ask_*.py' -q
```

The three existing Python Ask privacy/voice suites pass: 19 tests with synthetic Auth, database, quota and OpenAI boundaries. Client tests use Node 22.24.0. TypeScript also passed under Node 24.22.3. The memory-erasure script exercised empty/bigint/UUID disposable PGlite schemas, service-only reads, ordered writes, trimming, erasure and stale-request rejection. No hosted SQL was applied.

New checks cover opt-out and offline zero-POST behavior; consent timeout; typed/microphone/recording Retry repeat taps; voice-stage permission withdrawal; retained drafts; explicit native connectivity probe without replay; timeout/abort; successful explicit recovery; ignoring a timed-out late answer; account-switch abort/isolation; and response display/composer recovery while usage refresh never resolves. Deadline tests also verify timer cleanup and cancellation before dispatch.

First-answer timing, same renderer and controlled fixture (120 ms answer followed by another 120 ms held usage refresh), five sequential samples per version:

| Version | Answer visible, milliseconds | Median | Composer busy after answer |
| --- | --- | --- | --- |
| Base | 148, 135, 215, 129, 125 | 135 ms | 5/5 |
| Patch | 136, 143, 148, 155, 198 | 148 ms | 0/5 |

These are fixture timings with scheduler/renderer overhead, not device or OpenAI latency. They do not demonstrate an answer-speed gain. The verified improvement is releasing the composer when the answer arrives. Reproduce the comparison by saving the base Ask source with `git show BASE:'app/(tabs)/ask.tsx'`, setting `NOVA_ASK_SCREEN_SOURCE` to that file for the first run of `--latency`, then unsetting it for the patched run.

Environment failures are not test passes: two unrestricted/larger-heap Node 22 typechecks were killed with exit 137; the bounded 768 MB run is the completed validation. The optional Python privacy suite could not initially import `requests`; installing the full server requirements into a new disposable venv then hit the workspace disk limit. That incomplete venv was removed; after resources became available, a clean isolated install completed and the 19 Ask Python tests passed. This does not constitute a full backend-suite run. Existing server source is unchanged.

## Exact phone smoke test — NOT RUN

Prerequisites: a disposable eligible account A and peer account B in an isolated non-production auth/API environment, with synthetic OpenAI responses and request-count logging. Use an already installed compatible Expo SDK 54 / React Native 0.81.5 development client. A TestFlight binary will not gain this patch just by opening it. If no compatible development client exists, this phone test remains blocked; do not start a paid build for it.

In a separate checkout on the phone's development machine:

```bash
git switch --detach 426c3b53d6657aba4a12b7a702143029469b9b9a
git switch -c qa/ask-recovery-phone
git am /absolute/path/Nova_Ask_Recovery.patch
npm ci
```

Configure the public Supabase URL/client key for the isolated test project in that checkout. Set `NOVA_QA_BACKEND_ORIGIN` to the HTTPS origin of the already available isolated fixture API; the app config refuses non-loopback HTTP. Verify the origin before starting Metro and never leave it unset (the candidate defaults to the live backend). Do not put service-role keys in Expo configuration. Keep prototype flags unset and `EXPO_PUBLIC_ISOLATED_PREVIEW` unset: setting that flag deliberately disables AI requests, so it cannot prove an allowed Ask turn.

```bash
EXPO_PUBLIC_BACKEND_URL="${NOVA_QA_BACKEND_ORIGIN:?Set the isolated HTTPS fixture API origin}" npx expo start --dev-client --clear
```

Open that Metro session on the compatible development client, then run these steps on the phone:

1. Sign in as A with consent off. Open Ask and type `What causes rain?`. Tap Send three times, then tap the microphone. Expect the consent explanation, preserved draft, zero transcription/tutoring POSTs and no microphone recording. Dismiss/decline the sharing sheet and repeat; still zero POSTs.
2. Allow sharing explicitly. Return to the same draft. Delay fixture `/api/ask/consent` by two seconds and tap Send three times quickly. Expect a permission-check message, then exactly one `/api/ask` POST and one question/answer pair. Verify the current disclosure header and that no client history/guest ID is uploaded.
3. Return the fixture answer after two seconds while holding the secondary usage/achievement refresh. Expect the answer immediately at that response, an editable composer and no waiting spinner. With spoken replies enabled, check sound on the real phone, then Stop. Repeat muted.
4. Type a new fixture question. Drop its response, wait eight seconds, then 45 seconds after the tutoring POST. Expect slow-response text, then a timeout with the question restored and Send available. Expect no automatic second POST, even after background/resume or reconnection. A late original response must not appear.
5. Restore fixture responses and tap Send three times quickly. Expect exactly one additional POST and one current question/answer pair. This is an explicit new attempt; inspect usage rather than assuming a timed-out server request was canceled.
6. Turn on Airplane Mode and attempt typing and voice. Expect no AI POST, a retained draft and an offline/error message. Turn Airplane Mode off. If the offline banner remains on native, tap Check connection: expect only a consent GET and no question/audio. Tap Send yourself to continue. If the initial shared privacy read failed, also use the existing Try AI privacy again control.
7. Tap the microphone three times quickly during a delayed consent check. Expect one recording. Deny OS microphone permission once and confirm typed Ask still works. Re-enable permission, record a short fixture question and stop.
8. Make `/api/ask/transcribe` fail. Expect the held-recording Retry. Delay its consent check and tap Retry three times quickly. Expect one transcription POST. Restore transcription and expect one metered `/api/ask` after a fresh consent confirmation.
9. During a held transcription response, withdraw A's consent through the isolated fixture controller. Return the transcript. Expect the words in the composer, consent feedback and zero subsequent tutoring POSTs. Grant permission again and tap Send explicitly; the transcript must not be uploaded a second time.
10. Hold a tutoring response for A, switch to B, then deliver A's response. Expect no A draft, answer, recording or spoken reply in B. Repeat switching A → B → A before releasing the old response. Start a new B turn to ensure old cleanup does not unlock/relabel its request.
11. Confirm an already discovered free Archive clue still resolves locally offline without AI traffic or usage. Confirm a successful ordinary answer still offers Save to Journal and that existing quota-limit/Shop links work using fixture allowance states.

Record phone/OS/client version, patch commit, API origin identity, fixture delays, Send-to-answer timestamps, consent/transcription/tutoring request counts and usage totals for each step. Never include tokens or private content in the evidence.

## Limits and integration follow-up

- **No end-to-end exactly-once guarantee for an ambiguous manual retry.** The existing server does not expose a replayable client turn key/result lookup. Aborting fetch cannot prove the provider or server stopped. The UI never resends automatically and explicitly says a timeout/network-lost attempt may already have been processed and a new Send may use another question. A stable server replay contract is a separate coordinated backend change; none was invented here.
- The shared `useAskPrivacy` initial/read transport is unchanged. The Ask-attempt wait is bounded locally; it cannot abort an underlying consent GET whose helper accepts no signal. Initial consent-hook timeout/cross-screen behavior remains a shared-owner follow-up.
- No real OpenAI timing, native audio/permissions, VoiceOver rendering, phone networking or background/resume pass is claimed. React-test-renderer does not render native pixels. No web/native export or signed build was produced in this task.
- Recheck current issue #11 and the actual release head before integration. Reapply/cherry-pick this local patch with the Ask owner if the release Ask file has moved; preserve other lanes' edits. No merge or release is authorized by this report.
