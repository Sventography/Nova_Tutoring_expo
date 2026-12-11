# Existing screen polish — running log

Branch: polish/existing-screens-20261210. Pinned base: 426c3b53d6657aba4a12b7a702143029469b9b9a.
Local work only. No main/release branch changes, merges, remote pushes, builds, uploads, deployments, payments or hosted writes. Read issue #11 and latest ownership comments/open PRs before starting. Avoid startup, Ask, Island, Discover/quiz/Night Studio, onboarding, Journal and reward implementation paths owned by other lanes. This branch uses the candidate as source only; no claim of device verification.

## Pass 1 — Achievements

### Current behavior (three sentences)
Achievements shows study XP and level progress. It lists unlocked badges with dates and coin amounts, followed by locked badges. Unlock events trigger confetti and haptics.

### Findings
- Every mounted unlocked card starts a repeating JS-driven shadow/border animation; it has no effect cleanup and can continue after unmount.
- Existing XP progress has no spoken progress role/value or explicit remaining-XP wording.
- Section headings do not summarize earned or available badge counts.
- Placeholder level is shown while study progress is loading.
- Confetti/haptics are subscribed while mounted, without screen-focus/reduced-motion checks; deferred to a coordinated lifecycle pass.

| Idea | Effort | Performance risk | Decision |
|---|---|---|---|
| Static earned-card glow instead of endless pulsing | Easy | Removes per-card JS animation work | Implement |
| Remaining XP and honest loading level text | Easy | Negligible arithmetic/text only | Implement |
| Spoken XP progress value | Easy | Negligible semantic props only | Implement |
| Badge counts in existing headings | Easy | Existing array lengths only | Implement |
| Focus-aware, reduced-motion confetti/haptics | Medium | Requires lifecycle/device testing | Defer |

### Commits and tests
Appended below as each change is committed. Phone checks are instructions, not executed evidence.

## Remaining queue
- Completed: Achievements, Focus Practice overview and Quiz History passes.
- Focus Practice session history save recovery and authoritative answer provenance need separate review. The repeated-tap fix shipped in pass 11.
- Completed this continuation: Flashcards and Smart Review. Collections and Relax completed in passes 6–7; Certificates and Discord completed in passes8–9; Brainteasers and the Focus Practice session were completed in passes 10–11.
- Owned-by-other-lane screens: integrate/review their eventual patches separately, without merging here.
- Native device profiling, reduced motion, VoiceOver/TalkBack and large-text smoke remain outstanding.

### A1 — Static earned-card glow
- File: app/(tabs)/achievements.tsx. Removed repeating JS shadow/border loops; retain static gradients, border and glow. No reward or unlock logic changed.
- Test: with several earned badges, open Achievements, scroll down/up, leave/re-enter ten times. Earned cards should remain highlighted without pulsing; locked cards/dates/coins should match before. Device frame/memory timing is not measured.

### A2 — Clearer level progress
- File: app/(tabs)/achievements.tsx. Show remaining XP to next Study Level using existing provider numbers; show a loading label instead of a placeholder level before hydration.
- Test: fixture 40/100 XP at level 3 shows 60 XP to Study Level 4; loading hides the numeric level. Complete an eligible quiz and return: values must come from the existing provider, with no reward issued by this screen.

### A3 — Spoken XP progress
- File: app/(tabs)/achievements.tsx. Existing XP track exposes a progressbar role, current percentage and XP/next-level description.
- Test: VoiceOver/TalkBack should focus the track and announce its level and XP value; it must not expose a progressbar while loading. Actual native speech remains unverified.

### A4 — Existing badge counts
- File: app/(tabs)/achievements.tsx. Existing section headings include their list counts, including the existing First Twenty receipt when present; no unlock eligibility or totals are written.
- Test: empty earned list has no earned section; one earned badge shows Unlocked Achievements (1); an existing First Twenty receipt adds exactly one visible earned card/count. Counts describe currently loaded lists, not account hydration status.

A1–A4 local verification: five real-screen renderer fixtures PASS, covering static-card mounting, listener cleanup, level remaining XP, semantic progress/loading, and earned/locked/First Twenty counts. Native components/providers are mocked; no device timing or native accessibility claim. Command: node --test scripts/test-existing-screen-polish.cjs.

## Pass 2 — Focus Practice overview

### Current behavior (three sentences)
Focus Practice ranks topics using quiz history and saved mistakes. It shows review priority, scores, unresolved mistakes, and recovery counts. Each topic opens the existing practice session.

### Findings
- Footer promises targeted practice as a future phase although the screen already opens it.
- Summary presents zero priority topics/unresolved mistakes during load and after a failed read; stale values may also remain after failure.
- Generic practice buttons are hard to distinguish when spoken; icon-only Back has no label, and Retry is a small text target.
- Latest/average/focus and recovery answer labels lack context; priority wording emphasizes weakness.
- Overview uses a ScrollView for all topics; large-history profiling is still needed. No new virtualization/dependency in this pass.
- Shared authoritative answer provenance, persistence, duplicate answer/save handling and rewards remain deferred; not modified here.

| Idea | Effort | Performance risk | Decision |
|---|---|---|---|
| Encouraging accurate practice/empty/footer wording | Easy | Text only | Implement |
| Unknown summary values during load/failure | Easy | Existing flags, no reads | Implement |
| Topic-specific button names, Back/Retry labels and existing target sizing | Easy | Semantic/style props only | Implement |
| Explicit score and recovery metric labels | Easy | Text/wrapping only | Implement |
| Animate topic ranking changes | Medium | Extra layout/animation work | Defer |

### F1 — Accurate, encouraging wording
- File: app/focus-practice.tsx. Replaced weakness/future-phase copy with a clear existing first action; retained normal-quiz coin distinction.
- Test: open with no history, then with one completed quiz; empty guidance should explain how to populate the list, and footer should describe the existing topic practice accurately. Ranking/coin behavior must remain unchanged.

### F2 — Honest summary loading/failure
- File: app/focus-practice.tsx. Existing summary cells show an em dash until data loads successfully, instead of misleading zero/stale totals. No storage, ranking or request logic changed.
- Test: delay history read, then reject it; both cells stay unknown. Retry with fixture data must show the actual totals; a genuinely empty successful read must show zeroes.

### F3 — Clear existing controls
- File: app/focus-practice.tsx. Name practice buttons with their topic for assistive technology; first ranked button reads Start here. Label Back and Retry, with a minimum 48-unit Retry height.
- Test: first/second topic buttons must still navigate to /focus-practice-session with the exact topicId/title. Screen reader should distinguish topics and Back/Retry. Back without a navigation stack must use existing /quiz fallback. Native target/speech verification remains pending.

### F4 — Explain existing metrics
- File: app/focus-practice.tsx. Focus score pill says review need; latest/average scores identify quizzes, and recovery counts say correct review answers. Existing values, ordering and scoring unchanged.
- Test: compare all fixture scores/counts before/after; only labels should differ. At large text/small width, inspect labels for wrapping and overlap.

F1–F4 local verification: eight combined real-screen fixtures PASS on Node 22.24.0. Focus fixtures cover delayed/rejected history, existing retry recovery, genuine empty zeroes, unchanged topic route parameters/rank order and clear current copy. No provider, persistence or scoring implementation changed.

## Pass 3 — Quiz History

### Current behavior (three sentences)
Quiz History shows saved attempts grouped by subject and topic. Its Recent view shows the same attempts in date order. It also links to Focus Practice and offers confirmed local history deletion.

### Findings
- Topic groups with one or two attempts default expanded, but the toggle negates an undefined state instead of their displayed default: the first tap cannot collapse them.
- Existing By Subject/Recent controls and expanders have no selected/expanded accessibility state.
- Summary shows empty/stale totals during load/failure, and crowded header controls have no wrapping.
- Legacy normalization treats numeric score 1 as 100%; provenance/compatibility requires a separate reviewed data-contract correction. Not changed.
- Entire Recent history is rendered in a ScrollView; large-history memory/profile checks remain pending.

| Idea | Effort | Performance risk | Decision |
|---|---|---|---|
| Toggle from actual visible topic expansion state | Easy | One boolean fallback | Implement |
| Expose existing selected/expanded control states | Easy | Semantic props only | Implement |
| Unknown summary values during load/failure | Easy | Existing flags only | Implement |
| Wrapping header controls with usable targets | Easy | Static layout only | Implement |
| Animated group expansion | Medium | Extra layout work | Defer |

### H1 — First-tap topic collapse
- File: app/(tabs)/history.tsx. Toggle from the actual default-expanded value when no explicit selection exists.
- Test: a topic with one/two attempts should collapse on the first tap and reopen on the second. A topic with three attempts should start closed, open on first tap, then close. No attempt records are changed.

### H2 — Existing history control states
- File: app/(tabs)/history.tsx. Selected view and expanded groups expose current state and names; existing Focus Practice/Clear buttons have explicit roles/names. These are controls within the existing History screen, with no navigation additions.
- Test: switch Recent/By Subject, expand/collapse subject/topic, inspect semantic states; VoiceOver/TalkBack speech remains a physical-phone check. Clear must still require its existing confirmation.

### H3 — Honest history summaries
- File: app/(tabs)/history.tsx. All existing summary cells show unknown during loading/failure; successful empty history still reports actual zero counts.
- Test: delayed/rejected reads must not look like erased history or a zero best score; existing Retry should restore fixture totals. Existing records/scoring/storage remain unchanged.

### H4 — Wrapping header controls
- File: app/(tabs)/history.tsx. Title/copy use their own row; Focus Practice/Clear can wrap below, with 48-unit minimum control heights; existing view switch targets also use 48 units.
- Test: at 320-point width and large text, title must not be squeezed between actions; scroll to and use both actions and view selectors. Native layout/large-text verification pending.

### F5 — Review wording against actual navigation
- File: app/focus-practice.tsx. Empty title says Build your practice list, avoiding the suggestion that a quiz can start on this overview. Back says Go back because the existing navigation stack can return to History as well as the /quiz fallback.
- Test: empty guidance remains accurate; Go back follows the existing stack or /quiz fallback. Updated existing fixture names without changing behavior.

## Verification and limits

- Final real-screen fixture suite: 13/13 PASS on Node 22.24.0, using existing React 19.1.0/react-test-renderer and TypeScript dependencies. No installed dependencies or lockfile changes.
- Same tests against pinned base: 12 fail / 1 pass. The one/two-attempt History regression specifically fails because rows remain visible after the first collapse tap; this does not depend on new accessibility labels.
- Existing `node scripts/test-learning-history.cjs`: PASS for owner-scoped quiz/focus history, legacy isolation, concurrent writes, failures and queued deletion. This is fixture evidence, not hosted/device evidence.
- Full `tsc --noEmit`: exit 0, no diagnostics on the three-screen implementation (768 MB heap, Node 22.24.0); subsequent edits only adjusted two literal Focus labels and test assertions/docs.
- `git diff --check`: PASS. App changes touch only the three named screen files. No auth, rewards, persistence, dependencies, native configuration, navigation structure or prototype changes.
- No Android adb/emulator or Apple xcrun/device runner available. No native build/export, physical phone test, full app navigation, crash-log reproduction, startup/frame-time/memory benchmark, native screen-reader, Dynamic Type, hosted account or payment testing performed. No claim that these changes fix unrelated app crashes.
- Continuous earned-card animation work was removed by inspection and rendering without an Animated API, not measured in milliseconds or FPS. Copy/layout/semantic changes introduce no new timers, network calls, storage operations, subscriptions, assets or animation work.

## Exact phone smoke (not yet executed)

Use a future locally installed candidate with these patches and fixture/test accounts only. Existing TestFlight does not include this local branch.

1. Open Achievements with a test account containing multiple earned badges. Check existing dates, descriptions, locked list and coin labels match the fixture; earned cards retain a static glow.
2. Scroll through badges and leave/re-enter ten times. Confirm no pulsing or blank screen. Record native frame/memory metrics separately; visual impressions alone are not performance proof.
3. With fixture Study Level 3, 40/100 XP, confirm 60 XP to Study Level 4. Delay progress hydration: numeric placeholder level/progressbar must not appear. With VoiceOver/TalkBack, read the existing XP bar and confirm its level/XP value.
4. Open Focus Practice with no saved history. Read the empty guidance; successful empty summaries show 0. In a controlled failed/delayed-read fixture, summary cells show em dashes; Retry restores known totals.
5. With Physics and Art fixtures, select each named practice control. Confirm /focus-practice-session gets the original topicId/title. First ranked control reads Start here. Go back must follow the navigation stack or use the existing /quiz fallback.
6. Open History with Physics fixtures containing one, two and three attempts. One/two start expanded and collapse on the first tap. Three starts closed and opens on the first tap. Each toggles back on the next tap without changing records.
7. Toggle Recent/By Subject and expand/collapse a subject. Confirm scores/dates/attempt counts match fixtures and screen-reader selected/expanded states follow the visible state.
8. Delay/fail History reads with the local fixture harness. Summary cells remain unknown; Retry restores counts and best score. A genuine empty success shows zero counts, not a read error.
9. At a small-phone width and large text, inspect History header and view selectors. Confirm actions wrap, text stays readable, and scrolling reaches all controls. Native layout and text scaling remain unverified.
10. On a disposable history fixture only, tap Clear and Cancel: records stay. Tap Clear again and confirm: only existing device history is cleared. Achievements/coins/Study XP remain untouched by the existing deletion path.

## Still left

- Remaining Brainteasers work includes guest restart progress and signed-in submission replay. See pass 10.
- Deferred Medium ideas: focus/reduced-motion celebration, topic rank animation, group expansion animation. No animations added.
- Existing Focus session duplicate-tap/save-failure feedback and answer provenance; legacy History score-1 normalization; provider hydration and large-history profiling require focused reviewed fixes.
- All native/device checks above, crash triage and real performance measurements; cross-lane integration review on a separate candidate if later authorized.

## Commit index

Each app commit includes its own file/change/test note above. Supporting commits only record the loop or add fixture verification.

| Commit | Change | Files |
|---|---|---|
| 614bb1a | docs: record scoped screen polish loop and Achievements ideas | `docs/qa/existing-screen-polish.md` |
| e418b83 | perf(achievements): keep earned glow without repeating JS animations | `app/(tabs)/achievements.tsx`, `docs/qa/existing-screen-polish.md` |
| 627aea4 | polish(achievements): clarify remaining XP and loading level | `app/(tabs)/achievements.tsx`, `docs/qa/existing-screen-polish.md` |
| 93b4b29 | a11y(achievements): label existing XP progress track | `app/(tabs)/achievements.tsx`, `docs/qa/existing-screen-polish.md` |
| e73e7d1 | polish(achievements): summarize badge counts in existing headings | `app/(tabs)/achievements.tsx`, `docs/qa/existing-screen-polish.md` |
| 1e4e35b | test(achievements): verify earned cards and progress presentation with fixtures | `docs/qa/existing-screen-polish.md`, `scripts/test-existing-screen-polish.cjs` |
| 798f00e | docs: record Focus Practice behavior and five scoped ideas | `docs/qa/existing-screen-polish.md` |
| fecd6d6 | polish(focus): clarify the existing practice loop | `app/focus-practice.tsx`, `docs/qa/existing-screen-polish.md` |
| 2d70601 | fix(focus): avoid false summary totals while history is unavailable | `app/focus-practice.tsx`, `docs/qa/existing-screen-polish.md` |
| 0bba699 | a11y(focus): name existing topic and recovery controls | `app/focus-practice.tsx`, `docs/qa/existing-screen-polish.md` |
| b0bdb12 | polish(focus): make existing review metrics readable | `app/focus-practice.tsx`, `docs/qa/existing-screen-polish.md` |
| 63c2326 | test(focus): verify unavailable summaries and existing practice routes | `docs/qa/existing-screen-polish.md`, `scripts/test-existing-screen-polish.cjs` |
| 569713f | docs: record Quiz History behavior and five scoped ideas | `docs/qa/existing-screen-polish.md` |
| 6bd4f8f | fix(history): collapse default-open topics on the first tap | `app/(tabs)/history.tsx`, `docs/qa/existing-screen-polish.md` |
| 34dae02 | a11y(history): expose selected view and expanded group states | `app/(tabs)/history.tsx`, `docs/qa/existing-screen-polish.md` |
| c3cfb67 | fix(history): keep unavailable history summaries unknown | `app/(tabs)/history.tsx`, `docs/qa/existing-screen-polish.md` |
| 9110527 | polish(history): give existing header controls room to wrap | `app/(tabs)/history.tsx`, `docs/qa/existing-screen-polish.md` |
| 796ebe8 | polish(focus): align empty and back labels with existing navigation | `app/focus-practice.tsx`, `docs/qa/existing-screen-polish.md`, `scripts/test-existing-screen-polish.cjs` |

Final documentation-only commit adds this evidence, phone checklist and index; verify with `git diff --check`. To rerun the full fixture checks: `node --test scripts/test-existing-screen-polish.cjs` and `node scripts/test-learning-history.cjs`. Native/manual steps for each app commit are in A1–A4, F1–F5 and H1–H4 above.

## Continuation — passes 4 and 5

Resume source: e93f3de3eb852502e87f1a734002910a38b5ce00 on the same isolated branch. Rechecked issue #11/latest handoffs and active PRs. No Flashcards/Smart Review ownership collision found. No changes to another lane, navigation structure, auth, rewards, shared persistence, dependencies, native config or hosted services planned.

Pass 4 detailed review: [Flashcards](flashcards-review.md). Pass 5 will inspect existing Smart Review next. Each review/patch will also be delivered as a separate downloadable file; prior passes remain part of the cumulative packet.

Pass 4 implementation complete: FC1–FC4 and five real-screen fixtures. Pass 5 detailed review: [Smart Review](smart-review-review.md). Existing schedule-read failure permits destructive fallback rating; fix is limited to the existing screen's read-failure UI/action guard. Review intervals, keys, model, provider ownership and shared auth remain unchanged.

## Passes 4–5 final status

Completed eight Easy app changes in separate commits, detailed with files and tests in the Flashcards and Smart Review reviews. Five existing screens now reviewed/polished in total: Achievements, Focus Practice overview, Quiz History, Flashcards, Smart Review.

Validation: new combined real-screen fixtures 11/11 PASS; earlier suite 13/13 PASS; existing spaced-review and collection-storage scripts PASS. Full TypeScript exit 0, zero diagnostics (2,301 files, Node 22.24.0). Both newly fixed bugs reproduced against prior source. Changes add no assets, timers, animations, requests, routes or dependencies. No native/hosted run or measured speed claim.

Still left: Collections presentation (next unstarted screen), Flashcards bookmark pending/error and replay behavior; Smart Review owner hydration/account-switch/in-flight save lifecycle, duplicate padded-card display and mounted due-time refresh; native keyboard/large text/VoiceOver/TalkBack and real phone performance. Deferred Medium animations stay unimplemented. Previous per-screen remaining work remains listed above. No code push/merge/deploy/build/upload or main/release/107 write.

Downloads: individual reviews and app-only patches for all five screens, updated cumulative review, exact cumulative patch, separate commit series, fixture scripts, validation logs and a manifest are packaged together. Individual screen patches contain only that screen's app-file diff against original source 426c3b5; combined patch includes tests/docs and reconstructs the complete committed tree. Apply one route or the other on an isolated branch, not both.

## Continuation — passes 6 and 7

Resume from c0ada2ec107929183bc6999f8b9b3ba86c4be550 on the same isolated branch. Issue #11/latest handoffs and open PRs rechecked. Pass 6: [Collections](collections-review.md); then inspect the existing Relax screen. Only screen-local changes, fixture tests and reviews planned; no provider/storage/reward/auth/navigation/native/dependency changes.

Pass 6 complete: five Easy Collections app commits, six real-screen fixtures, and three reproduced pre-pass failures. Pass 7: [Relax](relax-review.md), limited to wording, labels, contrast and timing-preview layout. Existing breathing phase durations, countdown effects, SoundBar and practice tracking remain unchanged; focus/background behavior deferred to lifecycle review.

## Passes 6–7 final status

Seven existing screens are now reviewed/polished: Achievements, Focus Practice overview, Quiz History, Flashcards, Smart Review, Collections and Relax. This continuation adds nine Easy app commits (Collections C1–C5, Relax R1–R4), each with a file/change/manual-test note in its individual review. No Medium idea implemented.

Validation on final app source: 11/11 new screen fixtures PASS, plus 30/30 earlier screen/audio fixtures PASS; existing collection-storage and spaced-review scripts PASS. Full TypeScript exit 0/zero diagnostics on 2,301 files. Reproduced three Collections failures and the misleading Relax Resume label against pre-pass c0ada2e. App code was complete before final typecheck; subsequent edits only add tests/reviews.

Next unstarted screen at that checkpoint: Certificates (now completed below). Remaining Collections work: toast lifecycle, add/remove replay/error/draft durability and merged-set semantics, Test Me keyboard/large-text layout. Remaining Relax work: coordinated breathing focus/background behavior, reduced motion and actual timing/audio/device verification. All earlier per-screen deferred work remains outstanding. Native phone/speech/keyboard/Dynamic Type/frame/memory results are not claimed.

All seven reviews and individual app-only patches, cumulative patch and separate small-commit series, scripts/evidence/manifest are delivered in the updated downloadable packet. Individual patches apply to original source426c3b5 and touch only their screen file; the cumulative patch includes tests/reviews and reproduces the complete committed tree. Choose one application method on an isolated branch. Main/release/107 and other worker branches remain unchanged; no remote code push, build, merge, upload, deployment or production write.

## Continuation — passes 8 and 9

Recovered cleared temporary checkout from saved seven-screen mailbox, preserving exact last head d72d5e6 and tree f5e350ff. Same branch, original base426c3b53; no merge/rebase of other lanes. Latest issue #11/PRs checked. Pass 8: [Certificates](certificates-review.md); then existing Discord screen. Screen-local Easy changes only; shared storage/auth/rewards/native/config/prototypes remain untouched.

Pass 8 complete: four Easy Certificates changes plus five fixture checks. Pass 9: [Discord invitation](discord-review.md), fixing only the existing link action/recovery and presentation. Invite URL remains unchanged; no live opening, membership, message or network validity check performed.

## Passes 8–9 final status

Nine existing screens now reviewed/polished: Achievements, Focus Practice overview, Quiz History, Flashcards, Smart Review, Collections, Relax, Certificates and Discord invitation. This continuation adds eight Easy app commits (CT1–CT4,D1–D4), each documented with file/change/manual test in its review. All earlier44 commits were recovered exactly from the saved mailbox; the original d72d5e6 commit/tree match before further edits.

Validation: eight new fixture checks PASS plus41earlier screen/audio checks PASS; existing collection-storage/spaced-review scripts PASS. Full TypeScript exit0/zero diagnostics,2301files,Node22.24.0, exact lockfile fresh dependency restoration. App files were final before typecheck; subsequent edits affect tests/docs only. Baseline failures reproduced for duplicate certificate reads, overwritten export intent and repeated Discord dispatch. Diff check passes.

Brainteasers was next in this queue and is now covered in pass 10. Remaining Certificates work: native/web capture/share/print and preview geometry, account/provider/legacy privacy/lifecycle and auth-outage behavior. Remaining Discord work: physical opening/selection/speech/layout and invite/eligibility verification, no live invite contacted. All earlier remaining work remains listed; no native build/export or real performance claim.

Downloads include individual reviews/app-only patches for all nine screens, current cumulative review, exact cumulative patch, small-commit mailbox series, scripts/evidence/manifest. Individual screen patches apply to original base426c3b5; cumulative patch reproduces final committed tree. Choose one application method on a separate branch. No new features/tabs/bottom-navigation, shared auth/storage/reward/native/config/dependency changes, production writes, code pushes, app builds/uploads, merges or deployments. Main/release/107 unchanged.

## Passes 10–11 · Brainteasers and Focus Practice session

The polish branch now covers eleven existing screens. This pass started at `2f3de0e7fc841a89e00d4aea05a4dd42518bf8d8`, based on source `426c3b53d6657aba4a12b7a702143029469b9b9a`.

- Brainteasers shows accurate daily progress and completion, shares the blank-answer guard across its submit controls, and offers a scrollable layout and clearer connection feedback. The existing daily flow shares header and completion lines with draft PR #43 for Riddle Duel. [Review](brainteasers-review.md) · [Draft PR #43](https://github.com/Sventography/Nova_Tutoring_expo/pull/43)
- The Focus Practice session accepts one answer and advance per question, returns to the overview after direct entry, and clarifies its practice sources and spoken progress. This is a separate route from the earlier overview pass. [Review](focus-practice-session-review.md)

Seven new mounted-screen fixtures and 49 prior screen and audio fixtures passed. Five new regression cases fail on the previous source. The existing learning-history suite and full TypeScript check passed. The TypeScript run used Node 22.24.0 and checked 2,301 files in 27.15 seconds. Phone keyboard behavior, screen-reader speech, measured performance, and end-to-end reward and persistence checks remain open.

The full download contains all eleven reviews and individual app patches, the cumulative patch and commit series, and test evidence. Check each individual patch against source `426c3b5`, or use the cumulative patch to reconstruct this branch’s final tree.
