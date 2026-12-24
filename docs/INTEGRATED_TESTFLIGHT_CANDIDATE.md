# Nova stability and 40-clue ARG candidate

December 19, 2026. The user authorized a separate integration branch and a new internal TestFlight build. Original app branches and the existing signed build 113 remain preserved.

## Sources and rollback

| Role | Commit |
| --- | --- |
| Signed build 113 rollback | c5971a6c54f772a4fb12a175a0b48f07f6bb9d3c |
| Stability and voice walkthrough work | 1fbce7fb3d0535e93954383388c79fb40bc4db00 |
| Revised 40-clue ARG | 4d76166db53f42d3dfdba202ef23ebe6df89a96a |
| Shared ancestor | 30684701fcd0b758ba2bb3768aae011b3dafbc5b |

Candidate: `integration/nova-stability-arg-20261219`. Explicit rollback reference: `backup/build-113-before-integration-20261219`. ARG source reference: `archive/arg-40-clues-20261217`. Main, release/107 and original preview branches are not changed.

## Integration

The merge combines the [stability work](BUILD_113_STABILITY.md) with the [revised mystery](nova-archive-act1-connected-route.md). Ask retains voice recovery, transcript ownership, owner-scoped Journal saving and exact-once reward synchronization while using the new local story reply path. Flashcards pass positions in both list and fullscreen views. Shop retains galleries, sizes, variant validation and checkout guards alongside free inline clues. Island retains lifecycle protection and the new clue placement. The revised ARG intentionally replaces the old standalone archive routes and evidence model.

The optional story has 22 main clues, 12 optional Ask replies and six optional objects. It preserves sequential gates, local-date waits, automatic Clues entries and Nora/Nova text styles. A purchase or metered AI response is not required. Unimplemented Wellness, anatomy and subject-day progression proposals are outside this integration.

## Validation

Local verification used a fresh locked install and Node 22.23.5. The full typecheck and all 118 app regression scripts passed, including focused ARG/Journal/collector coverage and the Eastern Time calendar check. Three older test fixtures were reconciled with the new component and local-reply dependencies; their behavior assertions remain active. Git LFS assets were materialized and the pillow asset checks passed against the original files. The iOS and Android JavaScript bundles both exported successfully with 223 assets each.

All 240 backend tests passed across the full discovery run and focused reruns of seven checks whose initial isolated harness could not locate Node. Optional certificate and legacy-account checks were enabled. No backend source or live services changed.

The branch-specific CI installs the lockfile under Node 22.23.5, checks all app types and regression scripts, checks ARG calendar waits in America/New_York, and exports iOS and Android bundles using placeholder configuration. The existing server workflow also runs its isolated unit tests. Local results do not imply a GitHub CI result. Native fonts, VoiceOver, audio, cold restart and crash behavior still require device testing.

## Internal TestFlight

`testflight-integration` extends existing production signing configuration with store distribution and remote iOS credentials. The existing `preview` profile is ad hoc and cannot be used for TestFlight. Use `submit.testflight`, App Store Connect app 6758673903, and internal group NT Nova Testing. Do not submit to App Review.

The source still identifies as build 113 until the highest current EAS/App Store build number can be confirmed and all Expo/native iOS version sources updated consistently. Source integration and JavaScript exports do not constitute a signed binary or upload. Expo requires sign-in before a new build can be started.

No backend deployment, database migration, live payment activation or public App Review submission is included. Pending SQL and inactive merchandise mappings remain pending. Signing configuration inheritance is not a production deployment.
