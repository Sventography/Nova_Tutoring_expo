# Discord invitation review — pass 9

Branch: polish/existing-screens-20261210; stacked after Certificates fixture checkpoint8a80427. Original source426c3b53. Existing configured invite kept unchanged and never contacted during testing. No new routes, community feature, account/eligibility gate, external message or service integration. Other workers' files untouched.

## Current behavior (three sentences)
The existing Discord screen describes the community invitation, displays its configured URL, and opens that link. It also attempts to report opening failures. Its footer suggests a manual-copy fallback.

## Findings
- Synchronous try/catch surrounds an unawaited Linking.openURL promise; an asynchronous rejection is unhandled and the intended error is skipped.
- Repeated taps can open multiple link handlers without pending feedback.
- Footer suggests copying the invite, but the displayed Text is not selectable on native.
- Opening text claims a native Discord app will open, although an https invite may open a browser; action lacks role/busy state and explicit minimum target size.
- Invite validity, actual native handoff/browser behavior and any platform/community eligibility policy need separate review. No live invite request or membership action performed.

## Five ideas

| Idea | Effort | Slowdown risk | Decision |
|---|---|---|---|
| Catch async link-opening rejection | Easy | Await existing OS call only | Implement |
| Guard repeated opens and show pending state | Easy | One local ref/state; no timers or reads | Implement |
| Make existing fallback URL selectable | Easy | Static Text property | Implement |
| Accurate action wording and accessible target/busy state | Easy | Text/semantic/static style props | Implement |
| Automatic invite availability check | Medium | Adds network work/behavior | Defer |

## Commit notes and phone tests

Each numbered note records file, change and exact manual test. Native/manual results are not claimed.

### D1 — Handle opening rejection
- File: app/(tabs)/discord.tsx. Await the existing OS link action inside its existing try/catch so asynchronous errors reach the visible error alert. URL and action unchanged.
- Test: reject a mocked openURL promise: exactly one Could not open Discord alert and no unhandled rejection. A resolved call produces no error alert. Physical handoff/connectivity unverified.

### D2 — One pending link open
- File: app/(tabs)/discord.tsx. Synchronous guard protects the existing action before React disables it; Opening Discord… appears only while the OS call is pending. Success/error releases the guard. No timer or live invite probe.
- Test: hold mocked openURL unresolved and tap repeatedly in one batch: one call, disabled action. Resolve/reject: action recovers, and a later explicit retry opens once. Resolution indicates OS dispatch only, not successful server join/load.

### D3 — Usable existing fallback
- File: app/(tabs)/discord.tsx. Existing URL Text is selectable and named; footer/error point to that visible fallback instead of an unverified App Store listing. No clipboard dependency or extra Copy button added.
- Test: error alert tells how to use the current link; native long press should allow selecting/copying the exact unchanged URL. Link text never disappears while pending/failing. Native selection behavior remains unverified.

### D4 — Accurate existing action
- File: app/(tabs)/discord.tsx. Button says Open Discord without promising which installed handler will open; its stable name/hint and disabled/busy state explain the external handoff. Minimum height48. No navigation item or native handler added.
- Test: screen reader should announce named action, external-app/browser hint and disabled/busy state. At small width/large text it should stay reachable by scrolling. Actual handoff, native speech/layout and invite validity unverified.

## Small app commit index

| Commit | Change | File and manual test |
|---|---|---|
| 3dcb9d0 | fix(discord): catch asynchronous invite-opening failures | `app/(tabs)/discord.tsx`; see matching D note above |
| 4c88115 | fix(discord): prevent repeated pending invite opens | `app/(tabs)/discord.tsx`; see matching D note above |
| dce1d75 | polish(discord): make the existing fallback invite selectable | `app/(tabs)/discord.tsx`; see matching D note above |
| efd0b42 | a11y(discord): clarify external opening and busy state | `app/(tabs)/discord.tsx`; see matching D note above |

Fixture command: `node --test --test-name-pattern="^discord " scripts/test-certificates-discord-ui.cjs`. Supporting review/test commits add no product behavior.

## Final evidence and limits

- Three real-screen fixtures PASS: rejected open reaches one alert and explicit retry succeeds; three same-batch taps produce one pending dispatch; unchanged selectable URL and named action/hint/minimum target verified. Entire new suite8/8 PASS, earlier41/41 PASS, TypeScript zero diagnostics.
- Prior-source same-batch test reproduces three link dispatches instead of one. No live invite/request/Discord session or external message was opened; OS handlers are mocked. The test validates local recovery only, not invite validity, membership, network load or platform handler availability.
- No native device/emulator, actual browser/app handoff, long-press selection, screen-reader speech or small-phone/Dynamic Type verification. No timers, assets, network probes, clipboard dependency, route or feature added.

## Exact phone smoke (not executed)

1. Use a locally installed patched candidate and test the existing invitation only when desired. Tap Open Discord once; verify the OS opens its chosen Discord/browser handler. This is an external navigation, not a guaranteed join.
2. Use a controlled delayed OS-open fixture and repeat taps; only one dispatch should run, with Opening Discord… and disabled/busy state. Resolve/reject: action becomes available again.
3. Reject the open fixture: one Could not open Discord alert explains selecting/copying the visible link. Retry after fixture recovery: one new dispatch without another error.
4. Long press/select the displayed URL and copy it using the OS controls; confirm it exactly matches the configured invitation. No new Copy button or automatic clipboard write exists.
5. With VoiceOver/TalkBack and large text on a small phone, verify the named external action/hint, busy state,48-unit minimum button and scroll reachability. Verify community eligibility/availability separately; unchanged policies and invite validity were not inspected here.
