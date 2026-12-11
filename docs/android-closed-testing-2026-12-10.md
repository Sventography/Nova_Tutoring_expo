# Android closed testing continuation · December 10, 2026 Eastern

## Candidate and ownership

- Repository: Sventography/Nova_Tutoring_expo. Coordination: issue #11.
- Source pin: `release/107`, `426c3b53d6657aba4a12b7a702143029469b9b9a`; tree `4dd11753e197084700db8b1c503134d205890c1a`. PR #40 points to this head. Its old 107 test summary does not certify the later Android/build-109 source.
- Isolated local continuation branch: `fix/android-closed-testing-107`. The earlier Android Testing Readiness Review had proposed this branch but had not created a patch. Existing fixes `9e893f6` and `8b7e2fc` are already in the candidate; they were not duplicated.
- Current open PRs and active Work scopes were checked. Startup owns providers/UserContext/index; onboarding owns tutorial/sign-in and their Back/keyboard behavior. No edits to those files. Shared `eas.json`/`app.config.js` intent recorded in #11. Separate Island prototypes untouched.
- This pin identifies reviewed source, not an Android release proven on a phone. Latest exact-head check-runs returned only Vercel Preview Comments success; that is not an Android build/test result.

## Small implemented fix

The existing production profile can use the production API fallback if test inputs are missing. Reproduced by evaluating the pinned base config with an Android test profile and no backend variable; it returned the production API origin.

Added `android-closed-test`, extending the existing production build settings while selecting the preview environment, store distribution, remote signing, AAB output, no development client and no automatic version increment. Its main API and Supabase URL are pinned to the previously identified isolated staging services. A profile-specific config guard rejects missing/changed targets, absent/private/invalid client keys, legacy anon JWTs for another project, and iOS use. Errors omit key values. Opaque publishable keys still need a real staging identity check.

The original Expo output and all existing EAS profiles are unchanged. Native Android, native iOS, app.json, dependencies and lockfile are unchanged. No hosted configuration, key, database, payment, order or fulfillment changes.

**Boundary:** this guard checks the main build-time API/auth targets, not every feature's network route or the hosted API's database identity/payment mode. It is not authorization to distribute a binary or to use live services. Keep real-user and payment tests blocked until those checks pass.

## Version and signing findings

| Item | Finding | Evidence limit |
| --- | --- | --- |
| Android application ID | `com.sventography.novatutoring` | Expo and checked-in Gradle agree |
| Store version | `2.0.0` | Gradle and Expo read app.json |
| Android versionCode | `4` | Actual candidate source; highest used Play code not verified |
| iOS | Existing `2.0.0 (109)` preserved | No native iOS diff; existing resolved config unchanged |
| Release signing | Dedicated `signingConfigs.release`; no debug fallback | Static check, not a signed-artifact check |
| EAS credentials | `credentialsSource: remote` | Existing upload key presence, alias and SHA-256 not inspected |
| Output | `app-bundle` / `:app:bundleRelease` | EAS signing injection supplies the empty release config before Gradle |
| Direct Gradle | Raw `./gradlew :app:bundleRelease` does not fetch remote credentials | Do not treat an unsigned output as Play-ready |
| Native runtime | Hermes/new architecture; manifest `adjustResize`; root Back template present | Not executed on Android |

The Gradle comment mentioning an uploaded versionCode 2 is historical source text, not a current Play Console receipt. Check every track for used version codes before a future build. If 4 is already occupied, coordinate a new Android-only code; do not change iOS.

## Reproducible AAB command — prepared, not executed

Use a clean checkout containing this reviewed patch. Pin the exact resulting commit and lockfile before a real build. Local EAS compilation avoids the hosted build queue; it still requires an Expo login/network to retrieve existing remote signing credentials. No upload or submit command is included.

Prerequisites: Git LFS assets materialized, Node 22.23.5 (the profile pin), npm lockfile install, Android SDK/NDK/build tools matching the checked-in Expo/RN Gradle configuration, and a compatible JDK. The repository's Gradle wrapper pins 8.14.3. Local EAS ignores its `node`/image toolchain fields, so set the local versions explicitly. EAS CLI is pinned to 28.2.0; its parser and help were checked locally.

The public staging client key must be supplied from the isolated project in your local shell. Do not print it, paste it into this document or commit it. Local builds cannot rely on EAS Secret-visibility variables. The named preview environment must also be reviewed for unrelated live payment/service settings. A service-role key must never enter the client.

```sh
# Review these outputs before continuing. Do not run against an unreviewed tree.
git status --short
git rev-parse HEAD HEAD^{tree}
node --version
npm ci
node scripts/ensure-lfs-assets.cjs
node scripts/test-android-play-release.cjs
node scripts/test-android-closed-test.cjs
npx --yes eas-cli@28.2.0 whoami

# Only after the existing upload-key identity and staging pairing are verified:
# EXPO_PUBLIC_SUPABASE_ANON_KEY must already contain the isolated public key.
: "${EXPO_PUBLIC_SUPABASE_ANON_KEY:?Set the isolated public client key first}"
mkdir -p ../android-artifacts
EAS_BUILD_PROFILE=android-closed-test \
EAS_BUILD_PLATFORM=android \
EXPO_PUBLIC_SUPABASE_URL=https://gouhhltupxaycuysdtrw.supabase.co \
EXPO_PUBLIC_BACKEND_URL=https://nova106-wallet-staging.onrender.com \
npx --yes eas-cli@28.2.0 build \
  --platform android --profile android-closed-test \
  --local --non-interactive \
  --output ../android-artifacts/nova-android-2.0.0-4.aab
```

`--non-interactive` must fail if usable credentials are unavailable; do not generate/reset a keystore as a workaround. Do not add `--auto-submit`, switch to a hosted command, or run `eas submit` under this authorization. A Play service-account JSON is not necessary just to build; the existing `submit.play` still targets **internal/draft**, not a closed release, and was preserved.

After a future authorized build, record SHA-256 of the AAB, inspect package/version from its manifest, validate the bundle, and compare `keytool -printcert -jarfile ../android-artifacts/nova-android-2.0.0-4.aab` SHA-256 with **Play Console > App integrity > Upload key certificate** (not the separate app-signing certificate). A debug certificate, unsigned bundle, occupied code or wrong package blocks upload.

## Exact Android phone smoke test — NOT RUN

No adb, Android SDK/emulator, attached device or /dev/kvm was available. Browser viewport emulation and JavaScript exports are not Android runtime evidence. Use an isolated test account/backend and synthetic writing only. An AAB is not directly installable with `adb install`; use a separately authorized Play test install or a locally generated APK/APK set from the same candidate and signing identity.

Record phone model, Android/API version, RAM, installed versionCode, build SHA, navigation mode (gesture/three-button), text scale and staging identity. Run on API 30 and a current target-level Android version, including a lower-memory phone if available.

1. Clear app storage only on the disposable test installation. Launch online with the launcher; time tap → first usable entry screen. Pass: readable, interactive entry; no blank screen, crash or forced account. Repeat five cold launches on the same device and report median/range.
2. Start the tutorial, move forward, press Android Back, and finish guest entry. Pass: prior tutorial step/expected entry route; Back never bypasses consent/sign-in policy. Onboarding lane owns fixes here.
3. Open sign-in. Focus email then password using a normal keyboard, at default and largest text scale. Pass: active field, error and submit remain reachable above the keyboard; first Back dismisses keyboard, next Back returns through the existing route. No request is sent by a Back press. Use intentionally invalid fixtures rather than real credentials for error screenshots.
4. Enter guest Ask, type a synthetic draft without sending, show the keyboard, press Back once, then use existing navigation. Pass: keyboard dismisses, draft remains, no duplicate network submission. Start a test-account session only against verified staging.
5. Background with Home for 30 seconds; return from Recents. Repeat with keyboard visible. At the root, press Back and reopen. Pass: expected root background/resume behavior, no crash, no duplicate initial request, no stale signed-out/account data. Do not require an app exit if root Back backgrounds it.
6. Enable airplane mode, force-stop/reopen, then restore connectivity. Pass: usable cached/entry state and clear offline/recovery feedback, no request storm. On the staging backend simulate expired auth; verify recoverable sign-in and account isolation. Startup lane owns fixes.
7. Visit Discover → a lesson → quiz result; Night Studio → saved synthetic Journal note; enter/exit the fully 3D Island three times. Reopen the app. Pass: normal navigation and retained progress. Back must close the current existing modal/route rather than unexpectedly kill the app. No real reward slot, live charge/order or fulfillment.
8. Repeat the entry/keyboard/Back steps with TalkBack and both navigation modes. Capture failures with device/build, exact time, last steps, expected/actual outcome and redacted logs. Re-run cold-launch timing after integrating other lanes on the identical setup.

Useful collection commands, only after `adb devices -l` confirms the disposable device:

```sh
adb devices -l
adb shell dumpsys package com.sventography.novatutoring
adb logcat -c
adb shell am force-stop com.sventography.novatutoring
adb shell am start -W -n com.sventography.novatutoring/.MainActivity
adb shell input keyevent KEYCODE_BACK
adb shell input keyevent KEYCODE_HOME
# After completing the manual scenarios, inspect and redact locally before sharing.
adb logcat -d -b crash
adb shell dumpsys meminfo com.sventography.novatutoring
```

`am start -W` measures Activity startup, not first useful UI; record both separately. Do not use `pm clear` on a real user's app.

## Android tester checklist

- Join only through the closed track's copied, verified Play Console opt-in link, using the Google account allowed by its tester list/group. Leave an internal test first if it prevents closed-track eligibility.
- Install/update through Play; record Android version, phone model and app version. Use the provided disposable Nova test account or guest route, not private school/student content.
- Open daily for the requested 14-day period; sign in if applicable, then try a short lesson or one checklist action and report anything confusing. Stay opted in continuously. Daily sign-in alone is not proof of full app quality or Google's complete production-access criteria.
- Check first launch, resume, offline recovery, Android Back, keyboard reachability and large text/TalkBack using the smoke steps above. Report exact steps and screenshots without account details.
- Do not buy anything or create a real order. Android Play Billing is a separate unverified test track from Apple IAP and Stripe merchandise. All payment tests need explicit verified sandbox/license-tester setup.
- Give feedback and ideas through the channel actually shown on the opt-in page. Do not promise that a test completion guarantees production approval.

For applicable newer personal developer accounts, Google's minimum is **12 testers continuously opted in for 14 days**, followed by an application for production access and testing/readiness answers. This is a production-access gate; completing 14 days is not required before creating the closed test's opt-in link.

## What blocks a legitimate verified Play opt-in link

**Known gaps in this pass:** no signed candidate AAB; no upload-key fingerprint match; no native smoke test; staging pairing/key validity/payment mode not independently verified; no authenticated Play Console app/track inspection. No Play upload/publication was authorized or performed.

**Console requirements to check, not claims that each is missing:** account verification and app setup; store listing, privacy/Data safety, audience/content rating and access instructions; correct package and unused code; accepted AAB and signing; selected closed track/countries/tester list or group; feedback channel; required review approval and a published test release. Draft/pending-publication status does not expose an opt-in link. Copy the link from the closed track's Testers tab only once it is available, and verify opt-in/install with an eligible tester account. Allow for Play propagation. Do not fabricate a working link from the package name.

The Console navigation redirected to `google.play/business`; automatic approval review rejected reading that redirected page as outside the authorized Console. No Console release status could be verified. No further access attempt was made.

## December 9 developer update follow-up

Read the supplied Gmail thread `1a25cce0d55705c1` (Google Play, December 9). It gives a February 15, 2027 enforcement start for new memory/DEX product requirements. It asks for daily P90 anonymous-RSS/swap and bitmap memory review in Android vitals; apps over 10 MB DEX have an optimization/shrinking/obfuscation coverage requirement. Candidate release minification defaults to false. DEX size, optimizer coverage and real P90 memory are unmeasured, so compliance is not established. Enabling R8 without a signed release/device regression is deferred. This email does not create a test release or eliminate the closed-testing requirement.

## Initial validation record — retained history

- New fixture test first failed on the pinned source because the isolated profile was absent.
- New real-config fixture regression passes, including 13 unsafe inputs and unchanged iOS config.
- Base/current config comparison reproduced the production fallback and verifies unchanged complete existing production/iOS Expo output, existing EAS profiles, native directories, app.json and dependency files.
- Existing Android release, public-provider-config, Night Studio/build109 and isolated-preview scripts pass.
- EAS CLI 28.2.0's actual `@expo/eas-json` parser accepts and resolves the inherited Android profile: preview environment, store distribution, AAB, remote credentials, autoIncrement false, Node 22.23.5 and all four inherited safety flags false. Its `build --help` confirms `--local`, `--output`, `--platform`, `--profile` and `--non-interactive`. Only parser/help were invoked; no EAS build or credentials command.
- Real `@expo/config` evaluation with synthetic public inputs also returns 2.0.0 / Android 4 / iOS 109 and the intended staging API.
- Android JS export **did not pass**. First attempt stopped at 2,657 modules because `nova_login.png` was a Git LFS pointer. A retry with checksum-verified local asset materializations stopped when the shared dependency installation disappeared (`node_modules/expo` ENOENT; error formatting also lacked chalk). Temporary assets were restored to exact original bytes. No native build/device success is inferred.
- Full TypeScript check **did not complete**: process killed, exit 137, with no diagnostics returned. This is not a passing typecheck. No TypeScript application files were changed.
- Local checks used Node 22.24.0; the prepared build profile continues to pin 22.23.5. No SDK, emulator, signing or Play release verification was possible. `git diff --check` and byte-preservation checks pass.

## Follow-up verification — December 10, 2026 Eastern

Owner requested resolving the failed Android export and full typecheck, retaining iOS and coordinating with other lanes. Issue #11 and current PR heads were rechecked; Lane 4/6 successful bounded-heap checks informed this run. The exact application source remains `c71ec9f382f5418138cd444e48bbdfa6f18a1eed`, on the same isolated Android branch. The follow-up patch changes this verification document only; it does not combine other lanes' application patches.

### Input and runner corrections

- Replaced the symlink to the startup lane's deleted dependency directory with a private dependency directory, using local package hard links and independent directory/resolution paths. Nothing in the donor checkout was edited. This is a reused local installation, not a claimed fresh npm install. Both package-lock files have SHA-256 `07f8519375f2f997e7d6f48f51c6df97ec5a69dc34d053afd5aae9e00e44fc97`; TypeScript 5.9.3 and Expo 54.0.36 resolve inside the Android checkout.
- Found all 175 Git LFS objects locally and verified each candidate's size and SHA-256 against its pointer. Materialized only the 171 non-iOS files (235,222,641 bytes), with another checksum check after copying. iOS files were not hydrated or edited. Temporary materializations are restored after export so the patch contains no image/audio/native changes.
- Used a bounded TypeScript heap and ran export separately with one worker. Export output goes outside the checkout to temporary storage; this prevents the nearly full source volume from blocking copied assets. No app source, compiler settings, dependency versions, lockfile, feature flags or routes were changed to make checks pass.
- Disabled dotenv and offline Expo network lookups, cleared inherited public flags, and supplied only a synthetic publishable-key fixture with the profile's known staging origins and the four existing safety flags false. This is bundling, not a real account or staging-server test.

### Latest results

| Check | Result |
| --- | --- |
| Full TypeScript on c71ec9f | PASS, exit 0, zero diagnostics, 2,301 files; 56.76 seconds; process max RSS 979,616 KiB; compiler memory 854,473 KB |
| Android JavaScript/Hermes export | PASS, exit 0; 2,662 modules, 236.12 seconds; one 13,783,580-byte Hermes bundle, valid Hermes header; metadata lists Android only; all referenced files present. Process max RSS 1,906,716 KiB. Bundle SHA-256: `92db5e80126211fd8dfb980f799eb84740a62ddaef57ba6e7cc0d1355754bcbc` |
| Android closed-test fixture regression | PASS; all 13 unsafe-input cases and unchanged iOS output |
| Existing Android Play-release regression | PASS |
| Existing public-provider configuration regression | PASS |
| Existing Night Studio/build109 regression | PASS |
| Existing isolated-preview regression | PASS |
| EAS profile / output preservation and patch checks | PASS: actual EAS parser, unchanged complete existing Expo/iOS configuration and existing profiles; all temporary asset changes restored; only this document differs from the tested application SHA. Portable patches verified against their exact bases. |

Local execution used Node 22.24.0. The unmodified EAS profile continues to pin Node 22.23.5; local EAS builds require setting that toolchain explicitly.

### Re-run without a native or paid build

Prepare your own lock-matched installation and actual Git LFS assets first (`npm ci`, then the existing `node scripts/ensure-lfs-assets.cjs` if needed). Do not point Metro into another worker's mutable dependency directory. Check disk and memory before running the following sequentially:

```sh
node --max-old-space-size=1024 node_modules/typescript/bin/tsc \
  --noEmit --pretty false --extendedDiagnostics

# Compile synthetic inputs only; this does not install or launch an app.
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 CI=1 \
EAS_BUILD_PROFILE=android-closed-test EAS_BUILD_PLATFORM=android \
EXPO_PUBLIC_BACKEND_URL=https://nova106-wallet-staging.onrender.com \
EXPO_PUBLIC_SUPABASE_URL=https://gouhhltupxaycuysdtrw.supabase.co \
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_fixture \
EXPO_PUBLIC_COLLECTOR_REDEMPTION_ENABLED=false \
EXPO_PUBLIC_COLLECTOR_STAGING_MODE=false \
EXPO_PUBLIC_COLLECTOR_STAGING_WEB_PREVIEW=false \
EXPO_PUBLIC_NORAS_LANTERN_PREVIEW=false \
NODE_OPTIONS=--max-old-space-size=2048 \
node node_modules/expo/bin/cli export --platform android --max-workers 1 \
  --output-dir /tmp/nova-android-export-verified

node scripts/test-android-closed-test.cjs
node scripts/test-android-play-release.cjs
node scripts/test-public-provider-config.cjs
node scripts/test-night-studio.cjs
node scripts/test-vercel-preview.cjs
```

Use a clean shell without unrelated EXPO_PUBLIC variables; those variables can change bundle behavior. The fixture key is intentionally unusable for real sign-in. No signed APK/AAB, emulator/device session, hosted database/payment verification or Play opt-in receipt is produced by these commands. The exact phone smoke test and remaining signing/staging/Console gates earlier in this document still apply.

### Download/apply instructions

The initial patch/review are preserved as a historical pair. The updated cumulative patch is applied to `426c3b53d6657aba4a12b7a702143029469b9b9a` and includes the initial implementation plus this verification report. Apply either the cumulative patch alone, or the initial patch followed by the verification-only patch; do not apply both the initial and cumulative patches. All files are provided as downloadable copies. No branch push, merge, native/paid build, application upload, deployment, publication or production write occurred.

## Primary references

- [Expo Android signing and build process](https://docs.expo.dev/build-reference/android-builds/)
- [Expo local build requirements and limitations](https://docs.expo.dev/build-reference/local-builds/)
- [EAS profile schema](https://docs.expo.dev/eas/json/)
- [Google test-track setup and opt-in availability](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en)
- [Google personal-account testing requirement](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
