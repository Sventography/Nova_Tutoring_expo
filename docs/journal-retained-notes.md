# My Journal and Clues

The ordinary study Journal works with an empty discovery record. Once something has been found, a collapsed **Clues** section appears below personal notes when the reader has no search, edit or single-note view open. It contains only found material, in discovery order. Opening it has no effect on the story. There is no invitation, progress counter, navigation hint, follow state or completion banner.

The object and its saved copy share one renderer. Nora writes in red Reenie Beanie, Nova uses indigo italics, and impersonal records use neutral ink. Mixed exchanges preserve the speaker on each line, including the photographed conversation and its scalable text alternative. Paper is read-only and the user’s own notes retain their regular tools.

## Data boundaries

Personal accounts use the existing local Journal and journal_notes synchronization. Drafts and guest notes stay local. The fictional material comes from static authored text and a fictional screenshot. No personal Journal entry supplies story text.

Story progress is local to the current guest or signed-in profile. Each discovery has an independent timestamped key. A successful save unlocks dependent objects. Reopening a page does not duplicate it. Previous scoped discoveries remain readable and unowned keys stay isolated. Guest transfer still requires explicit confirmation and is limited to one destination on this device. It copies only earned discoveries, keeps existing records, leaves guest notes alone, and cannot issue a reward. Interrupted transfers remain bound to the original destination. Account deletion clears the associated discovery keys.

Ask resolves recognized questions against earned evidence, including short replies directly after Nova’s question. Text works locally. Voice keeps the existing consent, availability, transcription and safety gates before the same matching step. Ordinary tutoring proceeds through the normal checks. Story replies are stored separately from personal notes and never earn repeatable study XP.

## Verification

Use synthetic users to check restart, mixed old and new progress, interrupted guest transfer, account switches, deletion, writes with no storage space, real note synchronization and export. A second phone does not inherit local discoveries. Verify guest transfer on one device at a time. Cross-tab import races have not been tested.

## Reward security release gate
The old API accepted two fixed phrases as proof, allowing an authenticated client to attempt a claim without playing. The candidate endpoint now fails closed unless a trusted account-bound completion verifier is wired in **and** the existing reward feature switch is enabled. No verifier is wired yet: actual claims remain closed in this candidate; the database allocation function remains unchanged. Before release, implement independent server-side progression/eligibility, replay and concurrency checks; a copied client flag or imported local history must never qualify by itself. Existing production code and reward settings were not changed. Mocked endpoint tests and disposable SQL allocation tests are distinct from signed-in end-to-end verification.
The release candidate client also returns a closed receipt without contacting an older backend. This is a temporary hard gate, not a completed eligibility implementation. Remove it only after the trusted verifier and staging E2E checks pass.

## Server verification candidate
Four short, story-derived questions appear in the normal Ask Nova exchange after Session 017 (no AI credits or repeatable XP). The database chooses their order and holds the current nonce, progress, failure count and verification timestamp. Five incorrect answers trigger a 15-minute cooldown. The current nonce is account-bound, rotates after an answer and cannot advance twice; replaying Session 017 resumes. The new backend takes the account from the verified bearer token, not the request body. The reward transaction itself refuses new unverified claims, even through the legacy RPC. Existing receipts remain intact. No answers or personal journal text are stored by the verifier. Local imported discoveries do not grant verification. This verifies knowledge, not proof of human participation; answer sharing and multi-account abuse still need assessment. The client and backend feature switches stay off until staging tests and review. The questions are an optional reward debrief, not a requirement for finishing the free story. Review the extra conversational friction with blind playtesters.
