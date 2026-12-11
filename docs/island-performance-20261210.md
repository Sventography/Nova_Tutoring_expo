# Existing 3D Island performance patch

Base: `release/107` at `426c3b53d6657aba4a12b7a702143029469b9b9a`.
Local branch: `perf/island-lifecycle-20261210`. No remote branch is changed.

Issue #11 and all open PRs were checked before branching. This is the latest release head returned by GitHub; its existing Vercel status is successful (deployment `z7pk7ra1EhECJg4yAow8erhToQwY`). No Actions runs exist for that exact SHA. The historical release PR description describes an earlier 107 integration; it is not proof of current phone performance. Local baseline typecheck passed.

Direct scene-file overlaps were confirmed in the file lists of open PRs #4, #15, #27 and #57. PR #57 (`cursor/orbit-lab-walking-7160`, `32fd3a53de6e91487fc45fe0899b5295aa077d68`) is a separate prototype. PR #58 (`prototype/island-creative-world`, `aa761bac895f6219c9aa44c9595801469d52328c`) stacks on #57 and inherits its scene changes; #58's own diff changes the Island route and separate creative-prototype files. None of these branches is a base or modified by this patch. Later integration must reconcile the shared scene path. Issue #11 was checked again before handoff; the latest Android verification owns separate paths. No coordination comment, remote write, merge, deployment, build service, app upload, database or production mutation was made.

## Changes

- Replace the Island's drifting RAF threshold with a deadline schedule. Preserve the existing target of 30 FPS native and 60 FPS web; skip missed slots without catch-up bursts. Cleanup cancels the pending callback and rejects a callback already queued before stopping.
- Each cloud uses one instanced draw, sphere geometry and material for its six existing volumetric lobes, with explicit component-owned cleanup. Lobe transforms, shapes, materials and movement remain the same. Instances sort back-to-front as the camera moves; separate clouds now sort as batches. Check overlapping clouds on native devices as part of the visual gate.
- Remove the second identical `LearningEnergyBurst`, retaining the existing celebration once.
- Remove the duplicate in-scene level badge (the main Island progress card still shows level/XP); move the existing Full view control into the time row and give it a 44-point button target and accessible name.

Only the scene, its isolated frame helper, tests and this handoff change. No reward, XP, inventory, placement, auth, navigation, lesson or prototype contracts change. The existing genuinely 3D rendering and context-release behavior remain.

## Verification

### Measured fixture comparison

One fresh-browser sample per level, Chromium **131.0.6778.0**, software ANGLE/SwiftShader, 4× CPU slowdown. Baseline and patch used the same runtime, 390×844 viewport, DPR and fixtures. These are preliminary shared-host observations, not phone performance estimates.

| Metric | Level 1 baseline | Level 1 patch | Level 21 baseline | Level 21 patch |
| --- | ---: | ---: | ---: | ---: |
| First Three render, ms | 8,832.6 | 5,795.6 | 6,719.3 | 6,896.0 |
| Frames/second | 3.99 | 5.28 | 2.19 | 2.30 |
| Frame gap p95, ms | 326.0 | 315.6 | 804.1 | 476.8 |
| Median draw calls/frame | 135 | 81 | 585 | 515 |
| Scene attribute/index/instance bytes | 2,257,112 | 1,520,464 | 2,875,208 | 2,138,560 |
| Cloud geometry objects | 96 | 16 | 96 | 16 |
| Median submitted triangles/frame | 38,314 | 40,426 | 91,172 | 91,172 |

Scene buffers fall by **736,648 bytes** (32.6% at level 1; 25.6% at level 21). Cloud instancing culls each whole cloud rather than individual lobes, so some edge-of-view triangles remain submitted while draw calls fall. The late-stage first-frame time was slightly higher. More device runs are required before claiming a general speedup.

Full TypeScript checking, the full web export, and six focused scripts pass: frame scheduling; real React/Three cloud sorting and resource lifetimes; 25 offline Island authority checks; 720 ordered interest trios across four stages; collector placement/flags; and the existing robot lesson model. Cloud resource tests cover opacity changes and explicit instance-buffer, geometry and material cleanup.

Final recheck used Node **22.23.5**, TypeScript **5.9.3**, and the unchanged lockfile SHA-256 `07f8519375f2f997e7d6f48f51c6df97ec5a69dc34d053afd5aae9e00e44fc97`. Full configured typecheck (1 GiB heap), complete web export (2 GiB heap, one worker) and all six scripts exited zero. The existing WebGL failure/retry regression also passed at **390 px mobile** and **1280 px desktop**: failed startup stayed retryable; repeated retry and navigation recovered real 3D; hidden and away states each produced **zero draws**; returning resumed 3D without page errors. Native visuals and actual finger gestures remain phone checks. Browser screenshot capture timed out, so no rendered before/after appearance claim is made.

### Lifecycle and remaining memory question

The final application source matches tested application commit `d41d0bb6c0da4c651f77088a86eb22d4ff8a6cb2` (later commits revise the harness/report and remove an experiment). A complete ten-cycle test on that application passed: zero continued renders while hidden, resume using the same context, ten enter/exit/reopen cycles, one active context on return, ten old-context releases, unchanged scene buffers (2,138,560 bytes), one texture, unchanged synthetic level 21 / XP 35, and a real lesson opened directly from Discover.

**Unresolved:** forced-GC JS heap samples rose from 36.026 MB at cycle 1 to 40.490 MB at cycle 10. This is separate from the measured reduction in scene buffer allocations. A four-cycle control without screenshots also rose from 35.957 to 37.231 MB. An experimental explicit web-renderer disposer passed unit and three-cycle browser checks but did not remove the trend (35.442 → 36.613 MB); it is excluded from the final patch. Existing renderer teardown is preserved.

The heap cause is not isolated. The shared `components/islandFiber.web.tsx` wrapper and app/navigation ownership require coordination with the startup lane before further edits. Software-browser/automation retention remains a possible contributor; these measurements do not establish a phone leak. Phone GPU/process/JS memory must still be measured. No growing GPU-context count or earned-progress loss was observed.

Results and limitations are recorded with the accompanying profile JSON. A deterministic 10-second 60 Hz timestamp fixture with ±0.12 ms jitter produces 200 paints with the old native limiter versus 300 with the replacement. This verifies scheduling, not physical-phone FPS. Tests cover 60/90/120 Hz input, web cadence, a two-second stall and cancellation.

The browser profile uses only synthetic guest progress at levels 1 and 21, an advancing clock anchored at noon, 390×844 viewport, DPR 1 and Chromium software WebGL. The timing comparison uses a 4× CPU slowdown; separate lifecycle/heap runs use 1×. All external HTTP and WebSocket requests are blocked. These are controlled browser measurements; software rendering and CPU slowdown do not represent any particular lower-end phone. First-frame time means navigation start to the first completed Three.js render call, including app hydration and shader setup. It is not time to an OS-presented native frame. Scene bytes count unique CPU attribute/index/instance buffers, not total process/GPU memory. Heap samples are forced-GC CDP readings and contain fixture instrumentation overhead.

Initial multiprocess Chromium 158 and 131 attempts encountered renderer crashes or navigation timeouts. The isolated serverless runtime uses `--single-process --no-zygote --in-process-gpu --ignore-gpu-blocklist`. The baseline completed ten return cycles and progress checks, then an overly strict equality check on GPU geometry counts failed: visible uploads vary with animated frustum culling. The final harness instead checks context release, complete scene-buffer equality and stable texture counts, while recording GPU upload counts. These harness/runtime failures are retained in the evidence; no native crash is declared fixed.

Reproduce:

```bash
npm ci --ignore-scripts --no-audit --no-fund
# Node 22.12+ <23; existing LFS assets must be materialized.
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 CI=1 VERCEL_ENV=preview \
  VERCEL_URL=nova-island-local.vercel.app \
  node scripts/export-vercel.cjs --max-workers 1 --output-dir /tmp/island-candidate
QA_EXPORT=/tmp/island-candidate QA_CHROMIUM=/path/to/chromium \
  QA_CLOUD_SHARING=1 QA_PROFILE_OUT=/tmp/island-profile.json \
  python scripts/profile-island-browser.py
node scripts/test-island-frame-loop.cjs
node scripts/test-island-cloud-resources.cjs
node scripts/test-island-progress-authority.cjs
node scripts/test-living-island.cjs
node scripts/test-collector-placement.cjs
node scripts/test-island-robot.cjs
npm run typecheck
QA_EXPORT=/tmp/island-candidate QA_CHROMIUM=/path/to/chromium \
  python scripts/test-island-webgl-retry-browser.py
```

## Exact phone smoke test — pending

No physical phone, Android emulator or iOS simulator is available in this environment. Native load time, frame pacing, GPU/process memory, thermal behavior, touch polish and actual OS background/resume remain unverified. Do not infer TestFlight behavior from a local web export. The installed TestFlight binary does not contain this patch.

Use an already compatible Expo 54 / RN 0.81.5 development client with local Metro, or a separately authorized local development build. Do not start EAS, upload, deploy or install over the owner's TestFlight app for this check. If that client is unavailable, this remains blocked. Keep the baseline and patched JS on the same phone/client, network, orientation, brightness and thermal state; compare fresh launches with the same isolated test fixtures.

1. Use a disposable guest/test account; record level, XP, owned items and layout. From Discover, open a lesson directly before ever opening Island. Return to Discover. Do not use an account with real earned rewards.
2. On the pinned baseline, force-quit and reopen five times. For each, time tapping Island until the first complete 3D frame. Record median and worst time. Record a 60-second camera pan/zoom trace with Instruments/Core Animation + Allocations on iOS or Android Studio/System Trace + Memory Profiler on Android, with the same fixed fixture/palette. Repeat on the patch after cooling the phone. Report frame-time p50/p95 and peak/settled memory; a frame counter alone is insufficient.
3. Enter Island and return to Discover 20 times, including five immediate departures while the 3D scene loads. On every return, verify a fully rendered island and working pan, zoom, landmark focus and Full view. Check memory after cycles 1/5/10/20: it should settle, with no growing context/geometry count, blank view, crash or frozen scroll.
4. Background for 30 seconds and resume 10 times while Island is selected. Also background on Discover and return to Island. Verify the scene resumes, controls respond and previously earned progress/layout remain unchanged. Repeat once after locking/unlocking the phone and once offline after the JS bundle is loaded.
5. Repeat at synthetic levels 1 and 21; include placed decorations and three earned residents. Inspect clouds front/back, day/night lighting, the top-row controls and full progress card at normal and large text sizes. Trigger one fixture learning signal: one celebration should play. Reopen the app and compare level, XP, inventory and layout with the recorded fixture.
6. Open a lesson directly from Discover again. A 3D failure must leave the existing error/retry UI usable, with lessons still reachable. Pass only when the measured trace and these actions complete on the actual phone; record its model, OS, client identity, tested source SHA and results.

## Copyable integration handoff

```text
Nova Island performance: existing 3D Island only.
Base: 426c3b53d6657aba4a12b7a702143029469b9b9a (release/107).
Use the delivered cumulative patch OR the exact local Git bundle; do not apply both.
Keep separate Island prototypes untouched. Scene-file overlap: PRs 4, 15, 27, 57.
Verified: full typecheck, complete web export, six focused regressions,
ten browser enter/exit cycles, background/resume, retained fixture XP,
direct Discover lesson, and mobile/desktop 3D failure/retry recovery.
Scene buffer bytes fell 26–33%; draw calls fell in both measured fixtures.
Timing samples are preliminary. Native performance and visuals are unverified.
Unresolved: browser JS heap grew about 4.5 MB across ten returns.
Coordinate the shared Canvas wrapper/navigation investigation with startup ownership.
Run the six-step phone smoke test in this report before performance signoff.
No merge, paid/native build, app upload, deploy or production write was performed.
```
