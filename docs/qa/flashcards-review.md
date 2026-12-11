# Flashcards review — pass 4

Branch: polish/existing-screens-20261210. Pass starts at e93f3de3eb852502e87f1a734002910a38b5ce00, stacked on the earlier three-screen polish. Original source pin: 426c3b53d6657aba4a12b7a702143029469b9b9a. Issue #11/latest handoffs and open PRs rechecked: no active ownership of Flashcards or Smart Review found. All work local; main/release/107 and other workers' files stay untouched.

## Current behavior (three sentences)
Flashcards lets learners choose a topic and flip cards between questions and answers. Bookmarks save cards to the existing Collections screen. Smart Review opens the selected topic for spaced practice.

## Findings
- The adapter assigns topic-local numeric IDs when raw cards lack IDs. The list key uses only card ID/index, so switching topics can reuse an answer-visible row from another topic.
- Topic chips lack named selected states and search has only placeholder text; list defaults can swallow the first tap when the keyboard is open.
- Flip instructions encourage tapping without first trying recall; visible card labels can explain the action better.
- Haptic calls ignore rejected promises, allowing an optional device capability to create an unhandled error.
- Bookmark writes have no pending/error feedback and rapid taps can reuse stale saved state; save/unsave also needs account-switch/lost-response tests. Defer to a dedicated persistence/rewards review rather than changing shared providers here.
- Hardcoded card/chip colors, long topic lists, large-text/keyboard layout and save-modal reachability still need native profiling/layout checks.

## Five ideas

| Idea | Effort | Slowdown risk | Decision |
|---|---|---|---|
| Reset reused card faces when changing topic | Easy | Existing list remount only on explicit topic change; no new background work | Implement |
| Encourage recall before revealing the existing answer | Easy | Text only | Implement |
| Clarify topic/search/modal controls and preserve keyboard taps | Easy | Semantic/list/style props only | Implement |
| Handle unavailable haptics without unhandled errors | Easy | Attach rejection handlers to existing calls | Implement |
| Bookmark pending/error/replay recovery | Medium | Needs storage, owner-switch and reward review | Defer |

## Commit notes and phone tests

Appended per commit below. Native/manual steps are instructions, not executed results.

### FC1 — Reset faces on topic change
- File: app/(tabs)/flashcards.tsx. Scope the existing card list to activeId so topic-local card IDs cannot reuse another topic's revealed answer state. Returning to a topic starts its cards on the question side. No card data or save keys change.
- Test: reveal the first Physics card, select Art with the same numeric card ID, and confirm Art starts on Question. Return to Physics and confirm Question again; saved bookmarks must remain unchanged. Native scroll resets to the beginning of the newly selected topic.

### FC2 — Recall before reveal
- File: app/(tabs)/flashcards.tsx. Existing instruction and side-label text explain recall/reveal and the return-to-question action. No extra elements, progress counters or tracking.
- Test: Question label says tap to reveal; after one flip Answer says tap for question. Flip again to return. Spoken card names still include only the visible question/answer, not hidden content.

### FC3 — Clear controls and first keyboard tap
- File: app/(tabs)/flashcards.tsx. Topic chips expose topic/count/selected state; search has a stable label. Both existing lists preserve handled taps with the keyboard open. Existing Smart Review is named by topic and disabled without one. Existing modal actions have button roles, modal semantics and 48-unit target heights; topic chips also have 48-unit minimum heights.
- Test: type a topic query with the keyboard open and tap its chip once; selection should change. With VoiceOver/TalkBack, distinguish topic and selected state, search, review destination and modal actions. Android Back closes the existing saved modal. With no topic available, Smart Review is disabled and sends no route. Native keyboard/speech/modal layout remain unverified.

### FC4 — Optional haptics rejection handling
- File: app/(tabs)/flashcards.tsx. Catch rejected promises from the three existing haptic calls (flip, bookmark and topic selection), so unavailable feedback cannot create an unhandled rejection. Existing flip/save behavior is preserved.
- Test: reject all haptics in a fixture; topic selection, flip and bookmark should still execute without unhandled errors. A failed bookmark write must not be reported as a successful save by this change; its fuller recovery remains deferred.

## Verification checkpoint

- Five real-screen renderer fixture tests PASS on Node 22.24.0: topic ID reuse/reset, recall/search/semantic controls, haptic rejection, unchanged bookmark/unsave payloads and modal route, and no-topic review disabling.
- Regression on pre-pass e93f3de: switching from a revealed Physics card to Art with the same numeric ID leaves `Answer: Art answer` visible instead of the question (FAIL). The same test passes after FC1.
- Components/providers are mocked and no remote requests are permitted. Save/unsave checks prove UI contract payloads only, not provider durability/reward idempotency.
- Phone keyboard, modal/large-text layout, actual screen-reader output and native performance remain unverified. No new timers, assets, effects, services or animations.

## Exact phone smoke (not executed)

1. On a locally installed patched candidate, open Flashcards, try recalling a question, reveal it, then tap back to the question.
2. Reveal a card, change topic and return. Each topic change should start cards on the question side with that topic's content and the list at its start.
3. Search with the keyboard open. Tap a matching chip once; verify the topic changes without an extra tap. Clear search, choose a different topic and verify Smart Review still opens that exact topic.
4. On a disposable account, bookmark a card. Close the existing modal; save another card and use Go to Collections. Confirm the payload appears through the existing provider; reopen and remove its bookmark. Provider restart durability/reward idempotency is outside this UI patch and needs its own test.
5. With VoiceOver/TalkBack and large text on a small phone, check selected topic, search label, visible question/answer names, bookmark and modal actions. Android Back should close the existing saved modal.
6. Use the local rejected-haptics fixture to prove unavailable haptic feedback cannot cause an unhandled rejection; physical vibration behavior is still unverified.

Final validation: full TypeScript and existing spaced-review/collection-storage checks PASS; previous three-screen fixtures 13/13 and combined new fixtures 11/11 PASS. No native build/export/phone performance claim.

## Small app commits

| Commit | Change | File / test |
|---|---|---|
| bb630db | fix(flashcards): reset card faces when switching topics | `app/(tabs)/flashcards.tsx`; see numbered commit note and phone test above |
| 0e02b0f | polish(flashcards): encourage recall before revealing answers | `app/(tabs)/flashcards.tsx`; see numbered commit note and phone test above |
| 20dbd74 | a11y(flashcards): clarify existing controls and keyboard selection | `app/(tabs)/flashcards.tsx`; see numbered commit note and phone test above |
| 0d62a4d | fix(flashcards): handle unavailable optional haptics | `app/(tabs)/flashcards.tsx`; see numbered commit note and phone test above |

Fixture command: `node --test --test-name-pattern="^flashcards " scripts/test-flashcards-review-ui.cjs`. Supporting docs/tests are additional local commits, with no app behavior changes.
