# Creative Island: an isolated working draft

## Status and scope

Prepared on `prototype/island-creative-world`, starting from PR #57 commit `32fd3a53de6e91487fc45fe0899b5295aa077d68` (`cursor/orbit-lab-walking-7160`). The first draft is commit `aa761bac895f6219c9aa44c9595801469d52328c`; the refinement continues in the same draft PR #58. Coordination issue #11 and active PRs were checked before each pass. This is a stacked, reviewable experiment; the PR #57 branch and release branches are not modified.

The draft demonstrates the proposed loop: make something in a studio, keep a checkpoint, then explore a visibly richer 3D island. Walking is optional. Every studio is also accessible from the Studios list, and the map offers fast travel. Normal lessons continue through Discover in the original app.

**This code has not been delivered to TestFlight or installed on an iPhone.** The inherited iOS config still says build 109; that number does not mean this new JavaScript is in the existing signed build. No build number, dependency, native project, entitlement, production data, or release workspace was changed.

## What works in this draft

| Area | Implemented behavior | Deliberate limit |
| --- | --- | --- |
| 3D world | Central meadow, four connected districts, bridges, landmarks, overview orbit/zoom, walking joystick, shore/collision limits, contextual studio entry, map travel | A compact procedural archipelago, not the final large environment |
| Music | Six visible touch strings, tap or swipe in either direction, speed-aware note spacing, 13 fret positions including open, six tunings, chord buttons and a saved checkpoint | Synthesized tone; physical-device touch/audio latency still needs testing |
| Painting | Tapered brush strokes and bristle texture; selectable canvas base; individually chosen pour colors; spreading wet fronts that leave fixed pigment; thickness, tilt, drying, undo, edit/save | Stylized pigment deposition, not a physical fluid solver |
| Phone tilt | Browser orientation permission, neutral calibration, rotation handling, timeout/fallback | Supported secure browser contexts only; native gyro is not wired up |
| Writing | Evidence-based local craft notes, Story/Poem/Letter layout previews, individually selected phrasing edits, apply/undo/redo, retained original, saved-piece editing | A deterministic editing guide; no generative AI rewriting or Journal integration |
| Orbit Lab | Reuses the existing isolated orbit experiment, with closer/farther controls | No new science progression system |
| Growth | A music checkpoint, saved painting, and saved story each grow their district once | Demonstration milestones, not verified lesson achievements |
| Discoveries | Four first-visit keepsakes; revisits cannot duplicate them | No coins, wallet balance, purchases, XP, or account rewards |
| Save, print and share | Device-local collection; browser PNG paintings/styled HTML writing; isolated print document; native PDF export and platform share choices | Platform print/share dialogs and actual iPhone delivery need device validation |

Music supports Standard, Drop D, Drop C, DADGAD, Open G, and Open D. The checkpoint becomes available after playing four distinct string/fret positions across at least two strings. The standard Em chord/strum is one convenient way to try it.

Saved paintings, stories, keepsakes and creative checkpoints now survive closing/reopening on the same device. A separate prototype storage key distinguishes signed-in owners, guests and the standalone browser. Nothing is uploaded or written to real account progression. Collections hold eight paintings and eight pieces of writing; a ninth is refused without deleting an older creation. Existing pieces can be reopened, revised, exported or explicitly removed. Clearing the collection requires confirmation. Native audio creates temporary synthesized WAV cache files with cleanup; PDF exports use the platform cache.

## Refinement behavior

- **Brush:** pressure or drawing speed changes stroke thickness. A tapered body and seven translucent bristle tracks replace the uniform marker line. Rendering and export share the same geometry.
- **Pour:** choose the canvas base first, then select up to six cup colors in order, including custom hex colors. Palettes are optional shortcuts. A bounded wet front deposits pigment, spreads and loses mobility; reversing tilt keeps previously deposited color in place. Drying is permanent for that paint. A later cup can flow without reactivating the dry work. Tilt controls sit directly under the canvas, and pouring scrolls the canvas into view.
- **Guitar:** the visible strings near the top are directly touchable. Geometric crossings play the chosen fret for each unmuted string, in stroke order, with speed-sensitive spacing. Taps pluck one string. Releases stop input; cancellation, backgrounding, changing tuning and leaving clear pending playback. Accessible strum buttons remain available.
- **Writing:** critique shows excerpts and measurable observations about structure, clarity, repetition, pacing and the chosen form. Layout changes preserve words/punctuation and preview before application. Optional concise-phrase edits are individually chosen. Stale previews cannot overwrite new typing, and the original survives saved edits. This is an offline craft guide, not an AI judgment of the writing's quality.
- **Exports:** browser Save file downloads a 2080×1800 PNG painting or a styled HTML story. Browser Print opens a document containing only the selected piece; the system print dialog can print or save a PDF. Browser Share uses supported file/text sharing, with a download fallback. Native Save file/Share generate a PDF using the already-installed Expo Print and open Expo Sharing; native Print opens print options. No recipient is selected or message sent automatically. Cancellation never claims a completed delivery.

## Screen layout and visual evidence

The experimental entry adds one card to the original Island when enabled. It opens a separate full-screen world. Inside that world the primary choices are **Overview**, **Explore**, and **Studios**. The walking joystick and nearby studio action appear only in exploration mode. Collections and travel live in panels instead of filling the main view with persistent controls.

These are captures of the running browser implementation, not concept art:

| First view | After three creative checkpoints |
| --- | --- |
| ![Initial creative island](creative-island-preview/01-overview.webp) | ![World after checkpoints](creative-island-preview/05-grown-world.webp) |

| Guitar | Painting | Exploration |
| --- | --- | --- |
| ![Guitar fretboard](creative-island-preview/02-guitar.webp) | ![Painting studio](creative-island-preview/03-painting.webp) | ![Walking near a studio](creative-island-preview/06-exploring.webp) |

[Collection screenshot](creative-island-preview/04-collection.webp).

| Writing review | Selected-piece print view |
| --- | --- |
| ![Writing review with quoted evidence](creative-island-preview/07-writing-review.webp) | ![Only the selected story in its print document](creative-island-preview/08-writing-print.webp) |

## Safely check out on a Mac later

These commands create a fresh directory and leave every existing checkout untouched. Prerequisites are Git, Git LFS, Node 22.23.5 (the repository's `.nvmrc`), npm, and Python 3 for serving the standalone preview. `nvm` commands below assume nvm is already installed.

```bash
NOVA_CREATIVE_DIR="$(mktemp -d "$HOME/Nova-Creative-Island.XXXXXX")"
git clone --single-branch --branch prototype/island-creative-world \
  https://github.com/Sventography/Nova_Tutoring_expo.git "$NOVA_CREATIVE_DIR"
cd "$NOVA_CREATIVE_DIR"
git lfs install --local
git lfs pull
nvm install
nvm use
npm ci --ignore-scripts
```

### Standalone interactive preview

```bash
node scripts/build-creative-island-preview.cjs
python3 -m http.server 8082 --bind 127.0.0.1 --directory dist/creative-island
```

Open `http://127.0.0.1:8082` on that Mac. The generated `dist/creative-island/index.html` is self-contained. Its content-security policy blocks outgoing connections, and the entry point does not import account, commerce, or production app providers. It requires a browser that supports WebGL. Audio starts only after pressing **Enable sound**.

The standalone HTML can also be opened as a local file in a supporting desktop browser. An iPhone attachment/Files preview is not a guaranteed JavaScript host. A screen recording is suitable for reviewing the draft on a phone without a running computer. Actual phone-motion access additionally requires a browser's supported secure context and explicit permission; the manual tilt pad works without it. Browser storage is tied to its origin/file behavior; keep exported file copies before changing preview addresses, clearing browser data or uninstalling.

### Metro for an already compatible development client

Run this from the separate checkout, with the Mac and test iPhone on the same reachable Wi-Fi network:

```bash
EXPO_NO_DOTENV=1 \
EXPO_PUBLIC_CREATIVE_ISLAND=1 \
EXPO_PUBLIC_ISLAND_ORBIT_LAB=0 \
EXPO_PUBLIC_ISLAND_WALKING=0 \
EXPO_PUBLIC_ISOLATED_PREVIEW=true \
EXPO_PUBLIC_SUPABASE_URL='' \
EXPO_PUBLIC_SUPABASE_ANON_KEY='' \
EXPO_PUBLIC_BACKEND_URL='https://nova-backend-disabled.invalid' \
npx expo start --dev-client --lan --port 8082 --clear
```

This supplies the new opt-in flag for this Metro process, leaves both older PR #57 flags off, bypasses `.env` loading, and gives the app empty account configuration plus an intentionally unavailable backend. Use guest access, open the Island tab, and choose **Creative Island · prototype**. The new world's own walking and Orbit Lab work independently of the two older flags. Stop Metro with Control-C. Do not copy production credentials or change remote feature-flag environments for this preview.

If testing the original PR #57 features separately in this checkout, set `EXPO_PUBLIC_CREATIVE_ISLAND=0`, `EXPO_PUBLIC_ISLAND_ORBIT_LAB=1`, and `EXPO_PUBLIC_ISLAND_WALKING=1` in that same command. Those flags expose the original Island's experiments rather than this new world.

### Development-client compatibility

The client must already contain the native modules expected by this branch. A TestFlight/App Store build cannot become a Metro development client by changing an environment variable, and the EAS `preview` profile is not a development-client profile.

| Requirement | This branch |
| --- | --- |
| Expo / React Native / React | Expo 54.0.36-compatible SDK; RN 0.81.5; React 19.1.0 |
| Development launcher | `expo-dev-client ~6.0.21`; EAS `development` has `developmentClient: true` |
| Graphics | `expo-gl ~16.0.10`, `react-native-svg 15.12.1`, existing Fiber/Three native integration |
| Audio | `expo-av ~16.0.8` and existing file-system/audio support |
| Save/export | Existing AsyncStorage 2.2.0, `expo-print ~15.0.8`, `expo-sharing ~14.0.8` |
| Native configuration | Existing new-architecture project; iOS deployment target 15.1 |
| Device target | Physical-device development client; a simulator-only binary cannot run on an iPhone |

There is no evidence that a compatible development client is already installed on the user's phone. Both checked-in native configurations currently use `com.sventography.novatutoring.ios`. Installing a new binary with that identifier can replace the installed TestFlight app. This draft therefore does not include a device-install or paid-build step. A separately identified development app would require a distinct bundle identifier/scheme and appropriate signing in another explicitly isolated setup.

## Five-minute interaction review

1. **First view:** confirm the world remains 3D; rotate and zoom it. Open Studios without walking anywhere. In the real app, confirm ordinary lessons remain accessible through Discover.
2. **Music:** enable sound, select Em and brush a finger down/up across all six visible strings. Check ordered notes, slower/faster strokes, individual taps and mute behavior. Select Drop D and check the low string change. Keep the checkpoint once.
3. **Painting:** choose a base, draw a broad curved stroke and inspect its taper/bristles. Choose cup colors, pour, tilt right then left: the coverage expands and deposited paint stays. Dry, then tilt again: dry paint must not slide. Try leaving unsaved, cancel, name and save the work.
4. **Writing:** write at least 20 characters. Review the draft, inspect the quoted evidence, select a concise-phrase edit, preview, apply and undo. Preview Poem/Letter layout before applying. Save, reopen, verify the original is retained and the chosen layout survives.
5. **Explore:** use Map to travel to Music, open the nearby studio, and come back. Walk along a bridge with the joystick and release it. Movement must stop on release; shores and landmark footprints constrain movement. Use Stop to return to Overview.
6. **Science and discoveries:** enter Orbit Lab, change the orbit, and leave. Visit all four studios; collection should show four keepsakes. Revisit one and confirm the count stays four.
7. **Files:** use Save copy on a painting and writing piece. Check exact colors/texture/text and styling. Print each selected piece and confirm no other collection content is included. Try Share, including cancellation; your saved originals remain intact.
8. **Persistence/isolation:** reload or close/reopen. Saved pieces, original writing and creative checkpoints should remain. Switch test owners and confirm collections do not mix. Clearing only this preview requires confirmation; the original Island and account rewards remain unchanged.

On a physical iPhone, additionally check touch targeting, the home indicator/notch, audio onset, interruptions/backgrounding, camera comfort, sustained frame rate, battery/temperature, and portrait rotation handling. Those checks are still outstanding.

## Verification performed

- Full `tsc --noEmit` passes.
- Nine focused Node test files cover creative state/flag isolation, 468 guitar pitch/rate pairs plus geometric gestures/audio cancellation, 19 painting regressions, seven writing regression groups, nine collection/export lifecycle groups, navigation/camera sightlines, and the three existing Island/Orbit/guitar suites.
- Browser integration passes 13 grouped checks covering real WebGL; actual down/up strumming; alternate tuning; textured brushwork; selected base/cup colors; fixed pigment after reversal/drying; writing critique/previews/undo/redo; saved-piece rehydration; selected-piece PNG/HTML/print payloads; share capability/cancellation stubs; quota failure/retry; unreadable-data recovery without touching unrelated storage; original Orbit Lab; discoveries; map/proximity entry; confirmed reset; responsive layouts; no external requests or browser errors.
- Tested layouts: 390×844, 320×740, 667×375, and 1280×900. In landscape, scrolling reaches the walking controls and exit.
- Separate rendered joystick review verifies bridge traversal, stop-on-release, fast travel, and restored controls after opening panels. An observed observatory obstruction was corrected with sightline-based landmark fading and visually rechecked; landmarks regain full opacity in Overview.
- The complete Expo app exports an iOS Hermes JavaScript bundle with the new feature enabled and the original two flags off. This is compilation evidence, **not a signed native build or physical-device test**.

Reproduce the focused checks:

```bash
npm run typecheck
node --test \
  scripts/test-creative-island.cjs \
  scripts/test-creative-guitar.cjs \
  scripts/test-creative-paint.cjs \
  scripts/test-creative-writing.cjs \
  scripts/test-creative-collection.cjs \
  scripts/test-creative-world-navigation.cjs \
  scripts/test-island-orbit-lab.cjs \
  scripts/test-orbit-lab.cjs \
  scripts/test-guitar-neck.cjs
node scripts/build-creative-island-preview.cjs
python3 scripts/test-creative-island-browser.py
```

The Python integration runner requires Playwright and Chromium outside the app dependency tree. `QA_CHROMIUM` and `QA_CHROMIUM_ARGS` can select an existing browser. It starts its own loopback-only test server and writes evidence to `dist/creative-island-evidence`.

## Remaining product work

The strongest next step is one polished end-to-end district: a real, verified learning checkpoint unlocks a landmark; the learner can visit it, create something, save it to their account, and reopen it later. That needs the existing authoritative progress/reward contract, retry-safe server events, owner-scoped persistence, and device validation before release.

The current draft's studio panels are usable activities, not walkable building interiors. Expanding to a large world would need streamed areas/level-of-detail assets and clear travel options so distance never becomes a lesson prerequisite. Native motion painting needs a compatible sensor module and a deliberate native-client change. More realistic pigment mixing, richer guitar timbre, generative writing critique/rewrite with proper consent, cloud-backed galleries, art direction, large-text and screen-reader interaction, and real-device frame pacing remain future work.

## Isolation and handoff

The new flag is `EXPO_PUBLIC_CREATIVE_ISLAND`, default off unless exactly `1` or `true`. The heavy prototype is imported only after the optional entry opens. The existing 3D scene pauses while the modal is open and resumes afterward. Owner changes remount the preview and hydrate only that owner's prototype key. Writes are serialized after hydration; failed writes do not publish false saved state, malformed collections are not silently replaced, and removal targets only the specific preview key. No original scene implementation is replaced.

`vercel.json` disables Git deployments for the exact prototype branch before that remote branch is created. The review PR targets the experimental PR #57 branch, not a release branch. Native projects, dependency files, app version/build identifiers, EAS profiles, backend/database files, and existing 3D Island/Orbit implementations are unchanged. No merge, deployment, OTA update, signed build, paid build, or TestFlight action is part of this handoff.
