# Night Studio → Journal verification

Result: the learning worker's Night Studio screen is compatible with the Journal
draft fixes. The saved-note link opens the correct note, acknowledged local saves
survive a fresh process, and account/guest isolation passes in fixtures. No new
application correction was needed.

## Exact scope

- Common release-source base: `426c3b53d6657aba4a12b7a702143029469b9b9a`.
- Journal source: `a0a9b9d7f9032e805eaea22c1eef0f209c73499f`.
- Learning worker source: `6e30ee7132c8ec460fd56391a6294a944fedefb5`.
- Only the learning worker's `app/night-studio.tsx` diff was applied over the
  Journal commit, using `git apply` in a new local worktree/branch.
- Night Studio blob matches the learning commit exactly:
  `68f3b1760e69c5b24d5ec6656a1feaadbabfec5d`.
- Local branch: `verify/night-studio-journal-20261210`.
- Exact local import commit: `819fcc95e75699890a617bbd59f56a303dd5faff`.
- Checkout: `/workspace/scratch/8411cf646c42/nova-studio-journal`.

Issue #11 and latest open PRs were rechecked. The learning worker's original
Night Studio UI checks mocked `saveJournalCopy`; this test deliberately loads
the actual `journalStorage`, `journalModel`, Studio progress, Journal body blocks,
and both screen components. Other learning-screen edits were not imported. This
is verification of the Studio/Journal boundary, not a full release integration.
The original Journal and learning worker branches are unchanged. No Git merge,
remote code push, deployment, build, app upload, database/environment change or
production write was performed.

## Tests

Node 22.24.0:

```bash
node scripts/test-night-studio-journal-integration.cjs
node scripts/test-night-studio.cjs
node scripts/test-journal.cjs
node scripts/test-journal-adventure-restart.cjs
node --max-old-space-size=1024 node_modules/typescript/bin/tsc --noEmit --pretty false
git diff --check
```

The new integration suite passes **12/12 phases**, each in a separate Node
process. AsyncStorage uses disposable JSON files written and acknowledged on disk;
only those files survive each process. The network/auth provider is synthetic,
native host controls are renderer fixtures, and router parameters come from the
real Night Studio button handler. The actual Journal screen renders the selected
note and its real body blocks. No Journal save/read/sync function is mocked.

| Phase | Evidence |
| --- | --- |
| Offline save and open | Real lighting controls complete `photo-1`; Journal stores one `night-studio-photo-1`; the real button emits `/journal` with that `studioNote`; actual Journal displays the exact catalog lesson and hides an unrelated note. |
| Cold process restart, A | Restored Studio completion opens the same persisted note, with no duplicate. |
| Account isolation | B cannot open A's note or draft. B completes the same lesson and edits its own note through the real Journal editor; A's original remains intact. |
| Cold process restart, B | B's annotation restores. Switching the mounted Journal to A restores A's original plus A's draft; guest mode sees neither account's text. |
| Reconnect | Real Journal sync confirms pending notes against a synthetic service. A cannot sync B's pending queue. B then syncs its own annotation. Repeated sync does not add a write. |
| Cold process restart after sync | Both owners reopen their own versions with empty pending queues. |
| Intentional delete | B confirms Delete using the actual Journal handler. The note disappears locally and from the synthetic remote. |
| Cold process restart after delete | Studio still links to the old completed lesson; Journal correctly says it is unavailable and does not recreate it. A's copy survives. |
| Conflict/review | A synthetic newer remote version conflicts with the Studio copy. The real sync retains the lesson for review; Studio's button opens Journal with both versions visible. Save as a separate note preserves the account version and the lesson copy. |
| In-flight owner change | Pause A's local save, switch the mounted Studio to B, then release A's save. B gets no note/completion; A can reopen its own saved lesson. |
| Next lesson and route change | Complete the real second Photography activity. Its button selects `night-studio-photo-2`; changing the mounted Journal route back to `photo-1` displays the first lesson and hides the second. |
| Cold restart with two lessons | Studio's second-lesson link restores the second body, exactly two saved lessons remain, and guest cannot open either account lesson. |

The suite asserts zero wallet requests and zero external requests in every phase;
no reward answer is tapped. Successful fixture sync writes are owner-scoped and
independent of wallet/coin logic. Full-project TypeScript passes with zero
diagnostics. Existing Night Studio and Journal suites, including the eight
Journal/Adventure restart scenarios, pass on the combined source. Diff checks pass.

## Still unverified

- Actual iOS/Android AsyncStorage, OS force-quit, lifecycle behavior and physical
  device rendering. A fresh Node process proves the fixture persistence path;
  it is not a phone force-quit result.
- Real Expo Router navigation in an installed app. The test executes the actual
  button and Journal components with a fixture router bridge, not a native stack.
- Hosted Supabase policies, revoked/expired sessions and actual offline reconnect.
  The fixture service checks ownership but cannot prove hosted RLS.
- Browser and native exports of this combined source. They were not run for this
  boundary verification. Earlier full-app exports hit runner memory limits.
- The full learning patch (Discover/quiz/DiscoverySteps) with all other lanes.

## Exact remaining phone smoke

Use an already installed compatible Expo 54 / RN 0.81.5 development client with
this checkout and explicitly isolated fixture accounts A/B. Confirm test backend
identity before signing in. Do not install over TestFlight or start a new build.

1. Under A, open Night Studio with Photography selected. In the first lighting
   lesson set Key side to 8% and Key height to 68%. Wait for the saved completion
   message, then tap **View saved lesson in Journal**. Confirm **Rembrandt** and
   the lighting lesson body render; unrelated notes must not appear in this view.
2. Force-quit via the phone app switcher, reopen Night Studio and use that saved
   lesson button again. Confirm the same text and one copy of the note. Repeat
   once in airplane mode after the development client can reopen its JS bundle.
3. Create an unsaved Journal draft under A. Switch to B and open the same saved
   lesson route: A's note and draft must be absent. Complete the Photography
   lesson under B, open its Journal note and append `B private annotation` using
   Edit → Save note. Force-quit and reopen; B's annotation must restore.
4. Switch back to A. Its original lesson and draft must restore without B's
   annotation. Check guest mode: neither account's private text should appear.
5. While offline under B, edit the saved lesson, save and force-quit/reopen.
   Reconnect and Sync in Journal. The edit must survive without a duplicate.
   If the fixture account session expires, reauthenticate B before retrying;
   do not erase local data to recover.
6. Under B, intentionally delete the lesson note. Restart, reopen the completed
   Studio lesson and tap its saved-note button. Journal should show the lesson
   as unavailable and must not recreate it. Reconnect/Sync and check again.
   A's copy must remain intact.
7. If the isolated test service can seed a conflicting newer version, repeat the
   lesson-save conflict. Open Journal, inspect **Local changes to review**, choose
   **Save as a separate note**, then **Show all notes**. Verify both versions and
   that neither is visible under the other account. This is automated in the
   fixture suite; do not alter a production note to reproduce it.
8. Under A, use **Next lesson: Order of a setup**. Order camera → key light →
   inspect cheek shadow → reflector. Open its saved Journal note and verify the
   second lesson, not Rembrandt. Restart and use its saved-note button again.
   Verify **Show all notes** contains both saved lessons once each.

Wait for a save acknowledgement before each restart. An OS kill before storage
acknowledges a write is a separate device failure window, not guaranteed by these
tests. Existing installed TestFlight builds do not contain either local patch.

For the release integrator: preserve the two original source patches. If the full
learning patch is already applied, do not apply this imported Night Studio diff a
second time; reuse the new regression script and this report on that candidate.
The delivered verification patch contains only the new script/report, not the
imported Night Studio diff. Apply it after both original source patches (or in
this verification checkout). It introduces no additional product behavior.
