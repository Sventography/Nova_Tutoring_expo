# Journal and Adventure persistence handoff

Base: `release/107` at `426c3b53d6657aba4a12b7a702143029469b9b9a`.
Local branch: `fix/journal-adventure-persistence-20261210`.

Coordination issue #11 and its latest comments were read before implementation.
Open PRs were checked, including Journal #22/#28/#29, offline persistence #39,
release candidate #40, and separate Island prototypes #57/#58. Existing #39
changes are already in this candidate. The local startup lane has edits in
`app/AppProviders.tsx` and `app/context/UserContext.tsx`; neither is changed here.
No remote coordination comment, PR, branch update, merge, deployment, paid build,
upload, hosted account operation, or production write was made.

## Verified defects and fix

1. Before a draft read completed, New note / Edit could create a replacement draft
   and overwrite the only durable copy of the previous unsaved reply. A failed
   read also left those actions enabled. Journal now waits for draft recovery,
   disables editing actions during recovery, and offers an explicit retry on read
   failure. Account-scoped notes remain visible while draft recovery is pending.
2. Discard closed the editor before durable deletion. A failed remove left a draft
   on disk that reappeared after restart. Discard now waits behind queued draft
   writes, keeps the editor on failure, and disables edits while deleting.

Only `app/(tabs)/journal.tsx` changes application behavior. Storage schemas, shared
auth, rewards, Adventure content and checkpoint format are unchanged. Adventure
already commits choices before displaying feedback; tests verified that behavior
instead of adding an unnecessary implementation change.

## Regression evidence

The real Journal and LearningAdventure components run with React hooks and the
real persistence modules. Native host controls, fonts, network and AsyncStorage
are fixtures. The restart tests discard component and module memory while
retaining only the fixture disk. They are not OS force-quit or device tests.

`node scripts/test-journal-adventure-restart.cjs`: **8/8 pass**:

- Delayed draft recovery cannot be overwritten by New note.
- A failed recovery preserves the stored draft and allows retry.
- A failed discard keeps the editor; successful discard stays absent after restart.
- Only the second checklist item is checked after screen/module restart.
- Switching A → B → guest never renders A's draft; restarting A restores it.
- A's delayed recovery cannot populate B's screen after switching accounts.
- Adventure choice, feedback and subsequent scene survive restart and stay scoped.
- Failed Adventure writes do not show saved feedback; retry and unmount during a
  write keep the checkpoint with A, leave B's screen unchanged, and do not call
  completion. Clearing A's checkpoints preserves B's checkpoint.

On the unmodified candidate, the first three cases failed and the existing
checklist/owner/Adventure behavior passed (3/6 before the last two cases were added).

Existing suites passed:

```bash
node scripts/test-journal.cjs
node scripts/test-journal-keyboard-ui.cjs
node scripts/test-journal-formatting.cjs
node scripts/test-journal-model.cjs
node scripts/test-adventure.cjs
node scripts/test-journey.cjs
```

The Journal storage suite covers lost server responses, restart replay,
interrupted reads, account changes during sync, local/remote deletion and retries.
All providers are synthetic; this does not verify hosted database policies.

Full-project TypeScript **passes**, zero diagnostics, on Node 22.24.0:
`node --max-old-space-size=1024 node_modules/typescript/bin/tsc --noEmit --pretty false --extendedDiagnostics`.
It checks 2,301 files (835,599 KB compiler memory, 35.25 seconds). A focused
Journal/Adventure/import-graph check also passes (576 files, 4.43 seconds).
Earlier unrestricted runs were killed with exit 137 and a 640 MB bounded run
exhausted its V8 heap; these are not source diagnostics. The successful full
run used an independent dependency directory matching the exact candidate lock.

Web/browser limitation: the first local web export failed on unhydrated Git LFS
images. All 175 image/audio assets were temporarily hydrated from local copies
after checking their exact LFS SHA-256s. An unrestricted single-worker export was
killed (137); a final independent-dependency, single-worker export with a 1,024 MB
Node heap exhausted that heap (134) during bundling. The web export did not
complete, so browser integration was not run and is not claimed as passed.
Original asset pointer bytes were restored; no asset is part of the patch.

Apply the delivered mail-format patch to an isolated branch at the pinned base:

```bash
git switch -c review/journal-adventure-persistence 426c3b53d6657aba4a12b7a702143029469b9b9a
git am /absolute/path/Nova_Journal_Adventures.patch
node scripts/test-journal-adventure-restart.cjs
npm run typecheck -- --pretty false
```

No dependency or lockfile changes are required.

## Exact phone smoke test — pending physical-device verification

Use a compatible, already-installed Expo 54 / React Native 0.81.5 development
client running this patched checkout. Installed TestFlight builds do not contain
this patch. Do not replace TestFlight or start a build just for this test.
Use two disposable accounts A/B in an explicitly isolated test environment; never
production accounts or a release backend. Do not complete an Adventure ending or
claim rewards during this smoke test.

1. Start Metro from this patched checkout with the existing isolated test
   configuration (`EXPO_NO_DOTENV=1 npx expo start --dev-client --clear`). Confirm
   the test Supabase URL and backend are selected before signing in as A.
2. Open Journal → New note. Title: `A restart fixture`. Body: `Private reply A`.
   Wait two seconds after typing. Force-quit through the phone app switcher and
   reopen the development client. Open Journal. The same draft must restore;
   no new blank editor may replace it. Save note.
3. Edit that note. Replace its body with `☐ First` and `☐ Second` on separate lines.
   Save note. Tap only Second's checkbox. Wait two seconds, force-quit, reopen and
   open Journal. First must be unchecked, Second checked, and both lines intact.
4. Turn airplane mode on. Edit the saved note to append `Offline edit A`, save,
   force-quit and reopen. The edit must remain visible with sync pending. Turn
   airplane mode off, open Journal and tap Sync. Reopen Journal: one note with
   the edit, no duplicate or reversion. If a session has expired, reauthenticate
   A in the test environment and retry Sync; the local edit must remain intact.
5. Under A create another unsaved draft titled `A private draft`. Wait two seconds.
   Sign out, sign in as B, and open Journal: neither that draft nor A's saved note
   may appear. Create `B private draft`, wait, force-quit, reopen and confirm B's
   draft. Switch back to A: only `A private draft` must restore. Also check guest
   mode: neither account's draft may appear.
6. Under A tap Discard draft, wait until the editor closes, force-quit and reopen.
   The draft must remain absent. For the saved note, first cancel Delete and
   verify it remains; then confirm Delete while offline, wait, force-quit and
   reopen. It must stay absent. Reconnect and Sync; it must not reappear. Verify
   B's draft is unaffected.
7. Under A open Discover → a Learning Adventure. Tap one choice and wait until
   its feedback / Continue the story appears. Force-quit, reopen Discover and the
   same Adventure: choice and feedback must restore. Continue once, wait, restart
   again: the next scene must restore. Stop before any ending.
8. Sign into B and open the same Adventure: A's scene/choice must be absent. Make
   a different choice under B, wait, switch to A and verify A's original path.
   Repeat opening A's Adventure in airplane mode: saved feedback/path must work.

Read/write failures are injected in the automated tests because a physical phone
cannot reliably simulate disk errors. Waiting above is a manual observation
window, not a durability guarantee for an OS kill before storage acknowledges a
write. No physical phone, installed native client or hosted test session was
available to this lane.
