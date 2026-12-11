# Smart Review review — pass 5

Branch: polish/existing-screens-20261210. Pass starts after Flashcards fixture checkpoint 6ba5780. Original source pin: 426c3b53d6657aba4a12b7a702143029469b9b9a. No merge, deploy, push, build, tab, navigation, account-policy, model or storage-contract changes.

## Current behavior (three sentences)
Smart Review loads the selected topic's local review schedule. Learners reveal an answer, then choose Still learning or Got it! to set its next review date. The screen counts saved ratings and shows when no cards are due.

## Findings
- On a rejected schedule read, an error is displayed but the empty fallback schedule still produces an actionable review card. Rating can overwrite unread records with an incomplete schedule.
- Rating controls disable while saving, but no saving status is visible and their role/busy/disabled state is not exposed explicitly.
- A save failure retains the answer correctly but does not explain that the same rating can be retried.
- Opening an already-up-to-date topic gives the same congratulatory text as finishing a session, despite no work being done this visit.
- Fixed side-by-side ratings lack an explicit wrapping strategy for narrow/large-text layouts.
- Existing owner hydration/switching, in-flight save across owner changes, padded duplicate cards, and rechecking due times during a long-mounted visit need a separately scoped persistence/lifecycle review. These are not certified by this UI pass. No shared auth/provider/model edits here.

## Five ideas

| Idea | Effort | Slowdown risk | Decision |
|---|---|---|---|
| Pause rating after a failed schedule read | Easy | Existing effect plus boolean guard; no new reads | Implement |
| Show saving state and clear retry wording | Easy | Existing saving/error state, text only | Implement |
| Distinguish nothing due from completed practice | Easy | Existing reviewed count, text only | Implement |
| Label rating controls and allow wrapping | Easy | Semantic/static style props only | Implement |
| Animated completion feedback | Medium | Adds rendering/motion work | Defer |

## Commit notes and phone tests

Appended per commit below. Native/manual tests are instructions, not executed evidence.

### SR1 — Protect unread schedules
- File: app/review.tsx. Failed schedule reads now show Review paused instead of an actionable empty-schedule card. Existing rating handler also refuses to run during loading/read failure. Existing Back is the recovery route; no new action added.
- Test: reject AsyncStorage.getItem with a fixture schedule containing other records. No Reveal/rating control should be available and zero setItem calls should occur. Back/reopen with a successful read should recover all due records without overwriting them.

### SR2 — Honest saving and retry feedback
- File: app/review.tsx. Existing due/question label shows Saving review… during the write and announces updates politely on supported platforms. Save error explains that the retained answer can be rated again. No new spinner, timer or persistence operation.
- Test: hold setItem unresolved: saving text appears, count stays unchanged and repeat rating does not write again. Reject write: answer stays revealed, count stays unchanged, error explains retry. Retry success advances/counts once after durable write.

### SR3 — Meaningful completion wording
- File: app/review.tsx. Existing empty-due state distinguishes already-up-to-date topics from a session with saved ratings. It describes current scheduling rather than implying every returning card was mastered.
- Test: open a fully future-dated schedule with reviewed=0: No cards due right now. Review a due card successfully: count increments and Review complete for now appears. Failed saves must never trigger completion.

### SR4 — Clear, wrapping rating controls
- File: app/review.tsx. Existing rating buttons expose their names, disabled and busy state. Static layout allows ratings to wrap below each other with 48-unit minimum height. Review actions and timing intervals stay the same.
- Test: screen reader should identify both rating actions and saving/disabled state; at small width/large text the buttons should wrap and remain reachable by scrolling. Native layout/speech still unverified.

## Verification checkpoint

- Combined Flashcards/Smart Review suite: 11/11 real-screen fixtures PASS on Node 22.24.0. Smart Review tests execute the real spaced-review model with fixture AsyncStorage and no network.
- Against pre-pass Smart Review, a rejected read followed by Reveal/Got it writes an incomplete schedule (one write, expected zero); regression FAIL reproduced. Final screen issues zero writes in that state. Back/reopen with a successful read preserves the unrelated schedule record when saving the next rating.
- Delayed-write double tap produces one write; rejected save retains the answer and reviewed=0; successful retry advances once. Existing ten-minute Still learning timing, future-dated/no-card states and zero-coin policy remain unchanged.
- Full TypeScript PASS: exit 0, zero diagnostics, 2,301 files, 43.45 seconds, compiler memory 831,051 KB (Node 22.24.0; 1,024 MB heap). Final application files were in place before this check; only tests/docs added afterward.
- Existing spaced-review and collection-storage regression scripts PASS; previous three-screen suite remains 13/13 PASS. `git diff --check` passes.
- No native build, export, device/emulator, native speech/layout, frame/memory benchmark, hosted account or real payment run. Owner-switch/hydration/concurrent persistence risks listed above remain outside this pass.

## Exact phone smoke (not executed)

1. On a locally installed patched candidate with a disposable account, choose a topic in Flashcards and open its existing Smart Review action. Verify the selected topic title.
2. Try recall, Reveal answer, then Still learning. Confirm one saved review, next card/completion state and return after the existing ten-minute interval. Repeat with Got it on another due card to verify its existing later scheduling.
3. Use controlled local fixture storage failure/delay: failed read pauses review with zero write/reveal/rating action. Use existing Back, reopen after recovery and verify the old schedule remains. This is a fixture step, not a suggestion to damage phone storage.
4. Hold a write in a fixture; repeat taps must issue one write while Saving review… appears. Reject it: retain answer and zero additional reviewed count. Retry successfully: count once and advance.
5. With an already future-dated schedule, confirm No cards due right now rather than completion credit. A missing/empty topic still says no cards are available.
6. Use a small phone with large text and VoiceOver/TalkBack: reach both rating controls by scrolling, confirm wrapping, names and disabled/busy state, and confirm error text remains readable. Actual native results still needed.

## Small app commits

| Commit | Change | File / test |
|---|---|---|
| 5848363 | fix(review): pause rating when the saved schedule cannot be read | `app/review.tsx`; see numbered commit note and phone test above |
| d07a5ed | polish(review): clarify saving and retained-answer retry feedback | `app/review.tsx`; see numbered commit note and phone test above |
| a17edd4 | polish(review): distinguish an up-to-date topic from completed practice | `app/review.tsx`; see numbered commit note and phone test above |
| 9428154 | a11y(review): label existing ratings and allow narrow-screen wrapping | `app/review.tsx`; see numbered commit note and phone test above |

Fixture command: `node --test --test-name-pattern="^review " scripts/test-flashcards-review-ui.cjs`. Supporting docs/tests are additional local commits, with no app behavior changes.
