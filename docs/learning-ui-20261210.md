# Discover, quiz and Night Studio UI correction

Base: `426c3b53d6657aba4a12b7a702143029469b9b9a`, tree `4dd11753e197084700db8b1c503134d205890c1a`.
Local branch: `fix/learning-ui-20261210`.

Issue #11, latest handoffs and open PRs were inspected first; START and coordination updates are posted there. The latest `release/107` source includes build 109. PR #56 reports source checks; the connector returned no push Actions run for this merge SHA. The full SHA pins source, not a verified installed artifact. Island prototypes #57/#58 are untouched. No remote code push, build, merge, upload, deploy or production write was performed.

## Changes

- Discover names the next step and offers the existing quiz topic picker at the final step. Resume returns to the open mounted lesson without resetting its step. It does not promise persistence across a process restart. Returning to today's discovery now opens its introductory card.
- Signed-in quiz choices stay neutral until the server confirms correctness. The verified receipt has no answer text/explanation; the screen avoids a blank or guessed Correct answer field. Guest explanations remain unchanged.
- Cached questions expose Retry saved quiz; repeat taps start one resume. Offline copy no longer implies automatic answer submission. Save & leave returns signed-in learners to topics without manufacturing partial completion/history/certificates. Guest Finish remains unchanged.
- Night Studio shows saving/completion/review-copy feedback, opens the exact Journal note, and offers the next unfinished lesson on that bench. Existing updateStudio changes only the current bench's served ID. It does not complete the next lesson or mark a reward paid. Failed saves leave the activity retryable.

Journal persistence, reward/balance logic, verified-quiz hook/contracts, migrations, shared navigation, native configuration, dependencies and build identifiers are unchanged.

## Tests

Using Node 22.24.0, after `npm ci --ignore-scripts --no-audit --no-fund`:

```bash
node --test scripts/test-learning-ui.cjs
node scripts/test-night-studio.cjs
node scripts/test-verified-quiz-client.cjs
node scripts/test-quiz-wallet-recovery.cjs
node scripts/test-discovery.cjs
node scripts/test-discovery-practice.cjs
node scripts/test-discovery-browse.cjs
node scripts/test-journal.cjs
git diff --check
```

Eight new React renderer checks pass. They execute actual screen components/press handlers with fixture auth and service boundaries:

1. Discover lesson → topic picker → signed-in verified quiz → result, plus mounted-step resume.
2. Neutral pending feedback, repeated taps, server-correct color and completion only after the answer.
3. Early leave creates no result or completion side effects.
4. Cached-question reconnect with one resume for rapid repeated retry taps.
5. Lost-response recovery via the existing resume contract.
6. Verified incorrect feedback without inventing an answer key.
7. Solve the actual Night Studio lighting activity → canonical Journal payload/link → next lesson on only that bench.
8. Failed Journal save → retry activity → completion.

The pre-fix suite against the pinned base reported seven failures and one pass (lost-response recovery already existed). Existing Night Studio, verified-quiz checkpoint/replay, guest wallet, Discover model/practice/browse and Journal regressions pass.

Full TypeScript check is **unverified**: `npm run typecheck` and Node 22 retries were killed with exit 137. The final attempt used a 768 MB heap; it was also killed. No TypeScript diagnostic was emitted. The shared workspace also ran out of disk during documentation; the temporary baseline worktree was removed and this file was rewritten. A successful full typecheck is required at integration. Native/browser exports were not run.

The fixtures prove UI behavior and payloads, not hosted server/DB correctness, actual Journal rendering, native layout or accessibility. The existing verified-quiz client regression separately checks persisted replay. No physical-device or hosted staging test was performed.

## Exact phone smoke test — NOT EXECUTED

Prerequisite: use this patched checkout in an **already compatible Expo 54 / React Native 0.81.5 development client**, with a synthetic non-anonymous account and isolated Auth, quiz/wallet and Journal services. Verify all point to the same isolated project first. The installed build 109 does not contain this patch. Do not use production accounts/endpoints or build/upload another binary for this task. Hosted pairing and a compatible device client were not verified here.

1. Portrait small phone: Discover → Start this lesson → Next: Try it. Scroll to discovery search; tap Resume: <current title>. The same lesson must remain on step 3. Choose a quiz topic → Abstract Algebra. Confirm the signed-in online quiz, not the guest timer.
2. On a fresh fixture attempt, tap Save & leave before answering. Expect topics and no score/certificate/completion history. Reopen: expect the same saved question/attempt and no extra reward.
3. Double tap a choice while the fixture delays its reply. Expect Checking and saving your answer…, neutral grading colors and disabled choices. Release a correct receipt: expect the selected choice green and Correct. Your answer is saved. An incorrect receipt must show readable feedback and Continue without an empty Correct answer field. Fixture logs must show one answer and at most one credit.
4. Cache a question, enable airplane mode and reopen. After the failed check, expect the saved question plus Retry saved quiz. A choice must not send. Reconnect and tap Retry twice rapidly: expect one resume. Have the fixture accept an answer but drop its response; tap Retry after the error. Expect replay of the same saved choice and no duplicate credit.
5. Finish 20 verified questions, or use the fixture's final-question checkpoint. Expect the server-consistent score, one completion/history event and only verified XP/coins. Leave/reopen: no extra credit. Early exit must never show that result.
6. Fresh Night Studio fixture: choose Photography, Music and Welding → Open tonight's three. On Photography choose 8% in the Key side row (first stop), then 68% in the Key height row (fifth stop). Hold the Journal response: expect Saving lesson to Journal… and no completion link. Release: expect Lesson complete · saved to Journal, plus device-local/sync-pending text when returned by Journal.
7. View saved lesson in Journal must open the single Rembrandt note, ID `night-studio-photo-1`, subject Night Studio, containing its public lesson text. Other notes must remain. Return → Next lesson: Order of a setup. Double tap: Photography opens lesson 2, Music/Welding remain on lesson 1, no new note/reward merely from advancing. Verify reopen retains progress.
8. On a fresh fixture reject the Journal save. Expect Could not confirm the lesson save; no completion link. Enable saves and repeat the lighting activity; expect one canonical saved note and completion. With all three Photography lessons already done, expect the completed-bench message and no next-lesson loop.
9. Guest fixture: answer incorrectly, confirm local correct answer/explanation and Finish still work. Repeat the key screens with large text and VoiceOver/TalkBack; check control visibility, labels and feedback order. These native checks remain unverified.

## Handoff boundaries

Journal worker: buildJournalCopy/saveJournalCopy/syncJournal and the `studioNote` route parameter are unchanged. Confirm actual selected-note rendering, review-copy UX, sync and reopen with your persistence patch.

Rewards worker: no balance/receipt implementation changed. The existing Focus Practice writer still gets answer text from bundled cards, while the verified receipt supplies correctness only. A missing/stale local match can lack an authoritative correction there; any server explanation/answer contract change needs separate coordinated work. This patch corrects the quiz display only. No production migration was attempted.
