# Nine free interactive studios

December 26, 2026 · Integration and verification notes

Open **Night Studio → Interactive studios**. The shelf is available to guests and signed-in learners. Continue opens the most recently visited studio. The original 37 interests, Tonight’s Three, Guitar neck, Journal, and verified rewards remain available.

The starting point is PR #67 at `a6f845089a16432911e301b5760ecc5e111ef0ee`. Selected learning tools were adapted from `e3be547917d4dda74420e3733dd4ac90275375f5`. This branch keeps the integration branch’s revised 40-clue story, local dates, free discovery, Ask consent, shop and checkout. There are no additional subscriptions, entitlements, demo timers, backend routes or dependencies. Practice points and XP belong to individual activities. They cannot grant coins or purchases.

## Stages

| Stage | What to try |
| --- | --- |
| Shared learning flow | Learn, Practice and Review. Answer once, exit mid-review, reopen, finish and replay. The order holds during an attempt and the best result survives replay. |
| 1 | Guitar & Ukulele chord placement and timed changes, Piano ear training and both clefs, Painting & Drawing composition and color, Astronomy sky maps and lunar phases. |
| 2 | Cinematography exposure simulation, portrait lighting and shot coverage. Screenwriting has four project slots with up to three kept draft revisions per project. |
| 3 | Learn to Sing with optional microphone and an unscored simulator. Anatomy & Biology includes simplified diagrams, fictional cases and spaced recall. |
| 4 | Coding Lab with nine language modes, saved language drafts, reset recovery and cancellable exercises. |

All nine entries are enabled on this branch. For a staged release, change the individual enabled values in [the catalog](../features/nightStudio/labs.ts). Hiding an entry leaves its local data intact. Review each group on devices before making it available to learners.

## Storage and privacy

- Each studio has its own versioned AsyncStorage record per account. Guest is shared on that device. This storage is local and does not provide encrypted vaults, cross-device recovery or backup after uninstall.
- Settings clears one studio. Account deletion also removes the owner’s studio data. Failed saves offer retry, and stale writes are rejected. A forced termination can lose edits since the last completed write.
- Feedback uses on-device rules. An optional artwork photo is a visual reference. The studio does not add the photo or its URI to the save. Screenwriting offers an explicit copy to Journal under existing Journal sync rules.
- Live pitch uses temporary WAV segments on iOS and a browser audio stream on web. Android has simulator practice only because the existing Android recorder produces compressed audio incompatible with the PCM reader. The simulator cannot contribute accuracy scores. No microphone request is needed to read lessons.
- Coding Lab teaches limited syntax with a local interpreter and text previews. It limits source to 4,096 characters, a line to 512, generated ranges to 1,024 entries, and execution and output to 4,000 steps and 4,000 characters respectively. Full language runtimes and network requests are outside its scope.

## Verification and release checks

Run `node scripts/test-nine-studios.cjs` and `node node_modules/typescript/bin/tsc --noEmit` from the repository root. The regression script exercises all 31 lessons and 94 review questions with mocked platform services. It covers project switching, restart, retry, conflicting writes, owner erasure, playable instrument targets, lunar phases, recall timing, recording cleanup, language starters, short-circuit evaluation and cancellation.

Before a release, verify the following on physical devices.

1. Try small screens, large text, VoiceOver and TalkBack. Check fretboard scrolling, keyboard reach, diagrams, portrait performance and the painting drag handles.
2. Test microphone denial, interruption, backgrounding, stop, audio routing and temporary-file cleanup on iOS. Check pitch against known tones. Confirm Android uses the simulator without prompting. Try picking, cancelling and removing an artwork reference.
3. Switch accounts, force-close during edits, fill device storage and retry. Reopen a guest draft and a signed-in project separately. Confirm the Journal only receives intentional copies.
4. Have an educator review the anatomy illustrations, fictional case wording and voice exercises. Check that lessons remain useful without microphone or photo access.
5. Recheck the original Studio, free ARG route and existing checkout gates in a non-production environment. No live purchase, release build or deployment is needed for the source checks.
