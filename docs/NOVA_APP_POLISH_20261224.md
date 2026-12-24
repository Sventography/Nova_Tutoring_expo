# Nova app polish — December 24, 2026

Work is confined to `integration/nova-stability-arg-20261219`, starting at `cd3e6c89192f4fb2a2e0c5d292b21b62ce0a0c45`. The original app, donor branches and signed-build backup are separate references and are not updated by this work.

## Reviewed source

The newest available polish source is PR #87, `cursor/polish-speed-stability-2fa1` at `e3be547917d4dda74420e3733dd4ac90275375f5`. It was already merged into `release/107`. The full donor history differs on 277 paths and includes substantial new Night Studio, billing and backend work as well as incompatible older ARG behavior. It is not a safe wholesale replacement for this branch.

The saved PR #67/#68 compatibility patch was recovered with verified SHA-256 `a93b7bf1327a8cae7f7f52ddf53c57c33477de91584145cf5909146338989f24` and applied to its exact base. Later compatible core fixes were adapted from PR #87, with additional fixes identified during this review.

## Resulting behavior

- Companions fall back gracefully when art fails; larger gesture targets, animation cleanup and clear daily friendship feedback retain the existing award cap.
- Pink Dawn purchase aliases hydrate correctly and unequipping returns to Classic Nova. All 12 themes have checked readable text, gradient, pill and accent roles. Primary controls use a foreground derived from their actual fill; the measured minimum among tested pairs is 4.65:1.
- Quiz failures release their locks. Confirmed answers continue even if a balance refresh fails. Learner-facing messages do not expose provider errors.
- Discover preserves saved work after failed reloads, offers working progress retries and serializes reads with saves. Late callbacks cannot update a departed screen.
- Island has explicit lazy-scene retry and blur cleanup. Merchandise previews tolerate missing posters, release inactive web textures and keep vertical scrolling usable.
- Ask, Account and Discover show clear loading states. Ask respects safe-area spacing, coalesces and cleans keyboard timers, and keeps consent, free local story routing and account ownership intact.
- Startup content scrolls on compact or large-text screens. Existing Home links redirect to Island without adding a tab. Daily prompts wait during active Discover tours, the Island introduction and immersive lessons, retaining owner isolation and the existing once-per-day behavior.
- Shop labels preserve cents, reject unavailable or invalid prices and provide disabled accessible cash controls. Prices, catalog mappings, checkout gates and payment configuration are unchanged.
- Existing Night Studio completion can retry without discarding a draft or awarding twice. Painting practice checks the actual light/middle/shadow relationship.
- A repository-owned compatibility adapter bridges patched Metro watcher events to the installed Expo CLI observer, retaining existing dependencies and middleware behavior.

The revised 40-clue text, sequence, local-date waits, Journal ownership, Ask colors and free discovery path remain intact. The existing 37-interest Studio and its saved progress remain available.

## Larger Studio expansion

The user was asked whether to integrate the nine newer learning studios while preserving existing checkout, or to focus on the current app. That decision is pending. New subscriptions, paywalls, entitlements, B2B pages and backend/SQL changes are not included in this polish pass.

Review identified prerequisites for any later import: consent and accurate disclosure before remote critique, no online prompt preflight ahead of the existing Ask consent/local-story gates, verified entitlement handling, bounded Coding Lab ranges and correct boolean short-circuiting, persistent studio drafts/progress, and review-answer locking inside the state update. These are findings in the donor source, not claims that the inactive expansion is ready.

## Verification

Final verification used a fresh locked install and Node 22.23.5. The full typecheck and all 131 app regression scripts passed. iOS and Android Hermes exports and the complete static web export passed. Theme coverage checks 12 actual themes, 21 samples per gradient, composited pills and real reusable control functions. A real Metro filesystem-change smoke check waited for the dependency graph to be ready, then added a temporary TypeScript file: the installed Expo observer received a compatible event queue and the server remained responsive. Temporary probes were removed.

Independent review verified 29 protected files byte for byte and exact story, voice and purchase callback bodies in shared screens. Backend, SQL, dependency locks, native metadata, EAS configuration and assets are unchanged. No backend test rerun or live transaction is implied by the client regression results.

The cloud browser could not reach the isolated local server, so actual UI review used the repository’s automatically generated, non-production Vercel preview at the pinned source SHA. Verified guest entry, Discover and a complete three-step lesson, the five-coin first-completion reward and returning balance, Ask consent messaging, accurate Shop prices with closed physical checkout, a three-interest Studio plan, correct painting practice filed to Journal, and the rendered Island. No account login, AI prompt, real purchase or live account record was used. This review found and prompted the additional quiet-flow gate for daily greetings. Nine additional behavioral cases cover fresh guests, returning learners, tour replay, immersive lessons, focused/background screens, owner switches, pending writes, preference failures, unmount cleanup and the Island introduction. The full 131-script suite, typecheck and all three exports passed again with this gate included.

Physical-device gestures, font scaling, VoiceOver/TalkBack, keyboard/safe-area behavior, memory, audio and crash recovery still need device verification. The larger Studio expansion remains separate.

No production service, database migration, payment activation, version bump, signed binary, App Review or TestFlight operation is included in this pass.
