# Collections review — pass 6

Branch: polish/existing-screens-20261210. Continuation starts at c0ada2ec107929183bc6999f8b9b3ba86c4be550; original source pin 426c3b53d6657aba4a12b7a702143029469b9b9a. Issue #11/latest handoffs and active PRs rechecked; no Collections/Relax screen ownership conflict found. Shared Collections provider/storage and reward/auth/lifecycle work owned elsewhere stays untouched.

## Current behavior (three sentences)
Collections groups saved flashcards into sets and lets learners search, create, flip, or remove cards. Its existing Test This Set mode checks typed answers and can retry missed cards. The shared Collections provider handles saving and account scoping.

## Findings
- Each card renders both faces with opacity/scale and JS-driven animation. Both occupy layout and can expose hidden answer text to accessibility; outer flip button nests Flip/Remove buttons.
- Topic-local card ID/index keys can reuse revealed state after selecting another set.
- A nonmatching search produces a blank list. Empty guidance says create a set although the form creates a card in the active/default set.
- Inputs, set chips and test/editor actions lack clear accessible labels/states; keyboard taps can be swallowed and small controls lack explicit 48-unit minimum targets.
- Repeated Check Answer invocations before a state render can increment a correct score twice.
- Toast animation/timer cleanup and overlap, draft/add/remove replay/owner-switch behavior, title-merging removal semantics and long-history rendering need separate review. These are not certified by this screen pass.

## Five ideas

| Idea | Effort | Slowdown risk | Decision |
|---|---|---|---|
| Show only the visible face with sibling action buttons | Easy | Removes two animated layers/interpolations and hidden text | Implement |
| Scope card faces to selected set | Easy | Row remount only when set changes | Implement |
| Explain empty searches and collections | Easy | Text in existing empty placeholder | Implement |
| Label controls, preserve keyboard taps and size targets | Easy | Semantic/static style props; catch existing optional haptics | Implement |
| Guard repeated answer checks in existing Test Me | Easy | One synchronous ref guard; no services or timers | Implement |

## Commit notes and exact phone tests

Each numbered change below records its file, behavior and manual test. Native tests are instructions, not executed evidence.

### C1 — Visible card face and sibling actions
- File: app/(tabs)/collections.tsx. Replace dual animated faces with the currently visible question or answer. Card body, Flip and Remove are separate named buttons inside a noninteractive wrapper. Existing optional flip/remove haptics are rejection-safe. No saved data or removal contract changes.
- Test: before flipping, the answer text must not be rendered/read by a screen reader. Flip reveals the answer and flips back; Remove invokes only the original remove action, without flipping. No nested buttons or card flip animations remain; toast animation is unchanged.

### C2 — Set-scoped card faces
- File: app/(tabs)/collections.tsx. Include active set ID in existing card-row keys so two sets with the same card ID cannot share revealed state. No provider keys or records change.
- Test: reveal a card in Set A, select Set B with the same card ID and confirm B starts at Question. Return to A: Question. Saved contents/counts remain unchanged.

### C3 — Clear empty results
- File: app/(tabs)/collections.tsx. Replace the existing blank empty-list placeholder with guidance distinguishing a nonmatching search from no saved cards. Correct existing form guidance to say create a card, matching its actual behavior.
- Test: a nonmatching query says no matching cards in this set; clearing it restores cards. An empty collection explains bookmarking/creating, without suggesting an unavailable set-creation feature.

### C4 — Existing controls and keyboard taps
- File: app/(tabs)/collections.tsx. Name search/editor/test inputs and existing actions; set chips expose selection and saved-card count. Existing disabled actions expose disabled state. Both lists preserve handled keyboard taps; existing set/editor/card/test controls have 48-unit minimum heights. Remaining uncaught optional selection/light haptics now handle rejection.
- Test: with the keyboard open, select another set or tap Add Card once. Screen readers distinguish selected set, question/answer draft, clear draft and test controls. Empty drafts/check answers remain disabled. At small size/large text inspect reachability; Test Me's existing non-scrolling layout remains a separate unresolved concern.

### C5 — One check per test card
- File: app/(tabs)/collections.tsx. Synchronous ref prevents repeated checks before React commits feedback; reset only on the existing next/restart/retry/exit actions. The same guard prevents repeated Next calls from skipping a card. No scoring rules, normalization, records or rewards change.
- Test: enter a correct answer and trigger Check Answer twice in one event batch: score increments once. Trigger Next twice: advance one card only. Incorrect answers appear once in existing missed-card retry; restart/retry clears the guard so the next answer can be checked.

## Verification checkpoint

Six real-screen renderer fixtures PASS on Node 22.24.0: visible-face-only rendering/sibling actions, set-key isolation, empty-search guidance, control/editor payloads with rejected haptics, repeated check/next taps and missed-card retry. Synthetic providers only, no remote calls. The three bug-focused tests against pre-pass c0ada2e fail: hidden answer remains mounted, set switch retains a revealed answer, and repeated check counts twice. No assertion of provider durability or native layout/speech performance.

## App commit index

| Commit | Change | File and manual test |
|---|---|---|
| 16745a1 | perf(collections): render only the visible face with separate controls | `app/(tabs)/collections.tsx`; see matching numbered note above |
| f800adc | fix(collections): reset visible card faces when changing sets | `app/(tabs)/collections.tsx`; see matching numbered note above |
| 85e985a | polish(collections): explain empty searches and card creation | `app/(tabs)/collections.tsx`; see matching numbered note above |
| bace50a | a11y(collections): label existing actions and preserve keyboard taps | `app/(tabs)/collections.tsx`; see matching numbered note above |
| 6aaf337 | fix(collections): count each typed test answer once | `app/(tabs)/collections.tsx`; see matching numbered note above |

Fixture command: `node --test --test-name-pattern="^collections " scripts/test-collections-relax-ui.cjs`. Supporting review/test commits only document or verify the app changes.

## Final validation and remaining work

- Collections/Relax suite: 11/11 PASS; earlier three-screen + Flashcards/Smart Review + SoundBar suite: 30/30 PASS. Existing collection-storage and spaced-review regression scripts PASS. All fixture accounts/content synthetic; no network permitted. These do not establish native device or hosted-account behavior.
- Full TypeScript PASS, exit 0/zero diagnostics, 2,301 files, 24.30 seconds, compiler memory 851,856 KB on Node 22.24.0 with 1,024 MB heap. No dependencies, lockfile, tsconfig or source exclusions changed.
- `git diff --check` PASS. Only Collections/Relax app screen files changed during this continuation; shared providers/storage/rewards/auth and previous worker branches untouched. No native build/export, phone/emulator, real screen-reader/keyboard/large-text run, or measured speed/memory run.
- Toast timer/animation lifetime/overlap, title merging/removal semantics, duplicate Add Card writes, lost-response save/remove recovery, draft durability and Test Me keyboard/large-text scrolling remain separate work. Existing owner-switch storage tests pass, but UI provider durability and phone account changes are not newly certified.

## Phone smoke (not executed)

1. On a locally installed patched candidate with synthetic accounts/sets, open Collections. Before flipping, only question text should be visible/spoken; Flip reveals answer and flips back. Verify separate Flip/Remove controls by keyboard or screen reader.
2. Reveal a Set A card, select Set B with the same card ID and return: each new row starts on Question. Saved content/counts remain unchanged.
3. Search for a nonsense string: explicit no-match message. Clear search: cards return. Empty collection shows bookmark/create-card guidance and disables Test This Set.
4. Enter a question/answer draft with the keyboard open and tap Add Card once. Confirm unchanged selected-set payload/save and draft clearing after success. A storage-failure fixture must keep the draft and show the existing error toast. Save replay/duplicates are not fixed here.
5. Start Test This Set. Repeat Check Answer quickly or via keyboard submit/tap together: correct score rises once. Repeat Next quickly: exactly one card advances. Finish with a missed card, Retry Missed Cards and answer correctly; scoring/normalization should match before.
6. At small-phone width and large text, inspect named inputs, selected chips and 48-unit controls. Check Test Me reachability/keyboard; its pre-existing fixed-layout limitation remains unverified. Exit/back to Collections must still use existing controls; this patch adds no Android navigation behavior.
7. Remove a card from a disposable set and confirm the existing provider removes only the selected record. Do not use real learner cards to test deletion.
