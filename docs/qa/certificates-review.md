# Certificates review — pass 8

Branch: polish/existing-screens-20261210. Resume commit d72d5e6ead1df330e690838a6bf291482ddfecbb, tree f5e350ff1bd30d551d4ee5971af00e7277eae27f; original source 426c3b53d6657aba4a12b7a702143029469b9b9a. Temporary checkout was cleared; saved mailbox restored all 44 commits with exact original hashes/tree before edits. Latest issue #11 and active PRs checked; Certificates/Discord screen edits do not overlap the active workers. Shared auth, storage, eligibility, rewards and backend remain untouched.

## Current behavior (three sentences)
Certificates shows a sample preview, earned certificates, and older saved images. Earned certificates can be generated for sharing or printing. The screen reloads them when it gains focus.

## Findings
- Mount useEffect and useFocusEffect both read the same earned list on first focus; each service read also requests auth identity.
- Silent read failure/loading appears as No unlocked certificates yet.
- Export buttons allow repeated requests to replace a pending export, with no preparation feedback.
- Row layout squeezes title/name beside fixed-width actions; actions lack explicit accessible names/roles and capture-only content is offscreen but not hidden from accessibility.
- Preview scale/layout geometry needs real visual and capture tests; deferred.
- Account hydration/switching, auth-outage fallback, legacy device-global images, current-name override and provider persistence require separate privacy/lifecycle review. This pass does not certify their correctness. Share/print wrappers' existing error/fallback behavior and physical capture remain unverified.

## Five ideas

| Idea | Effort | Slowdown risk | Decision |
|---|---|---|---|
| Read earned certificates once on focus | Easy | Removes redundant initial service read | Implement |
| Separate loading/failure/empty presentation | Easy | Existing request plus status only | Implement |
| Guard repeated export requests and show preparing state | Easy | One synchronous ref and existing pending state | Implement |
| Readable wrapping actions and accessibility labels | Easy | Static style/semantic props only | Implement |
| Rework sample preview scaling | Medium | Needs rendered visual/export verification | Defer |

## Commits and phone tests

Each numbered note records the changed file and manual test. Native/manual tests remain instructions, not executed evidence.

### CT1 — One earned-list read per focus
- File: app/(tabs)/certificates.tsx. Remove redundant mount effect; retain existing focus-triggered refresh and legacy-image read. No service implementation changes.
- Test: initial focus makes one listCertificates call; leaving/re-entering focus makes one more. Legacy image read still occurs once on mount. No eligibility or content changes.

### CT2 — Honest list status
- File: app/(tabs)/certificates.tsx. Show loading while existing read is pending and a clear failure message on rejection. A successful empty list alone displays No unlocked certificates yet. Existing focus action is the recovery route; no new button/read contract.
- Test: delay/reject list read: no empty-success claim or stale earned actions. Leave/re-enter focus with a successful fixture result: earned cards return; genuinely empty success shows normal eligibility guidance.

### CT3 — One pending export
- File: app/(tabs)/certificates.tsx. Synchronous guard prevents repeated share/print taps replacing the active export. Existing pending state disables earned export actions and labels the requested action Preparing…; existing effect unlocks after success/failure. No export format/target or persistence change.
- Test: tap share/share/print in one batch: one capture/share only. Hold capture pending: actions stay disabled/busy. Fail capture: existing error appears and actions recover; retry captures once. Verify print uses the original earned record/name/score and no award is created. Native capture/share/print still need phone tests.

### CT4 — Readable existing actions
- File: app/(tabs)/certificates.tsx. Earned metadata takes a full row with wrapping action layout and 48-unit minimum action heights. Existing earned/preview/legacy actions are named buttons; legacy image has a descriptive label. Offscreen capture content is hidden from native accessibility while remaining mounted for capture.
- Test: small-phone/large-text title/name/actions must fit and scroll; screen readers distinguish certificate-specific share/print actions without entering hidden capture content. Generated layout/bytes and legacy routes stay unchanged. Native layout/speech/capture unverified.

## Fixture checkpoint

Five real-screen fixtures pass on Node22.24.0: one read per focus; delayed/failed/empty state; first-request export intent under repeated/conflicting taps; failure recovery/print retry; action labels and hidden capture semantics. On pre-pass d72d5e6, targeted tests fail: initial focus makes two earned reads, and same-batch share/share/print changes the first intent to print. Mock capture/share/print only; no physical certificate export or provider privacy certification.

## Small app commit index

| Commit | Change | File and manual test |
|---|---|---|
| b2431ec | perf(certificates): avoid duplicate earned-list reads on entry | `app/(tabs)/certificates.tsx`; see matching CT note above |
| b49aa15 | fix(certificates): distinguish unavailable certificates from an empty list | `app/(tabs)/certificates.tsx`; see matching CT note above |
| 09c3328 | fix(certificates): guard repeated exports and show preparation status | `app/(tabs)/certificates.tsx`; see matching CT note above |
| 7fff54b | a11y(certificates): clarify earned actions and narrow-screen layout | `app/(tabs)/certificates.tsx`; see matching CT note above |

Fixture command: `node --test --test-name-pattern="^certificates " scripts/test-certificates-discord-ui.cjs`. Supporting review/test commits add no product behavior.

## Final evidence and limits

- Five Certificates fixture tests PASS; combined Certificates/Discord8/8 PASS. Earlier screen/audio suite41/41 PASS; existing collection-storage/spaced-review scripts PASS. Mock OS/capture/provider services and synthetic content only; no real certificates awarded or exported.
- Full TypeScript exit0/zero diagnostics,2301files,22.09seconds, Node22.24.0/TypeScript5.9.3. Fresh `npm ci --ignore-scripts --no-audit --no-fund` restored the exact lockfile dependencies after temporary checkout recovery; package/lockfile unchanged (lock SHA25607f8519375f2f997e7d6f48f51c6df97ec5a69dc34d053afd5aae9e00e44fc97). This was dependency setup, not an app build.
- Previous initial-read and first-export-intent failures reproduced against d72d5e6; final fixtures verify loading/failure/recovery, first-request capture, pending action state and capture failure/retry. New tests use snapshots of pending props before resolving the fixture, avoiding React renderer instances' live-prop mutation.
- No native build/export, physical screen-reader/layout, print/share service, browser html2canvas capture, provider/account-switch isolation, legacy privacy or measured frame/memory validation. Preview scaling and lifecycle/provider issues in Findings remain outstanding.

## Exact phone smoke (not executed)

1. Use a future locally installed patched candidate with a synthetic earned certificate (known title/name/score/date). On focus, verify one list read using a controlled fixture logger. Leave/reopen: one more. Legacy image loading remains separate.
2. Delay/fail the earned-list fixture: show loading/error, never No unlocked certificates yet. Leave/reopen after recovery: known earned record returns; a truly empty success shows eligibility guidance. Do not use real learner records to simulate failure.
3. Tap Generate & Share repeatedly, then Print immediately. Only the first requested export should run; Preparing…/disabled state should last until completion/failure. Verify exported title/name/score/date and share sheet manually.
4. Reject fixture capture: existing error and enabled actions return. Retry Print: one new capture/print flow. Verify actual printer/share cancellation/failure behavior separately; the unchanged wrappers may have their own limitations.
5. On web separately, check Generate & Download, Print Preview and earned Print with popup/canvas behavior. These paths are not established by native capture mocks.
6. At small-phone size/large text with VoiceOver/TalkBack, titles/names/actions must wrap/scroll and each earned button must identify its certificate. Offscreen capture content must not receive focus. No privacy/account-isolation claim is made; account-switch/provider gates remain separate review work.
