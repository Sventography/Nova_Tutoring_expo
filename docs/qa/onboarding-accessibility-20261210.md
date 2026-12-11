# Existing Nova and Lunis tutorial — accessibility and native keyboard status

## Native keyboard result: BLOCKED / NOT RUN

The owner requested testing with an existing compatible development client if available. This session exposes Linux x86_64 only. There is no reachable iPhone/Android device, native-device control connector, USB device bus, KVM, local Expo device record, Android SDK/emulator/adb, Xcode/xcrun/devicectl, or libimobiledevice/usbmuxd tooling. No compatible installed native client could be reached or verified. This says nothing about what the owner has installed on their own phone.

No native keyboard was opened. No iOS/Android keyboard screenshot, IME overlap measurement, real native Back event or physical-device pass is claimed. The earlier 320×320 browser check is a resized viewport, not a keyboard test. No build, install, merge, remote push, app upload, deploy, OTA update or production write was attempted to bypass this availability limit.

## These are the existing screens

| Screenshot/source | What it is |
| --- | --- |
| `app/(onboarding)/tutorial.tsx` | The existing eight-slide Nova/Lunis tutorial. Same route, same completion key, same eight original illustrations in the same order. It is not an additional login tutorial. |
| `app/sign-in.tsx` | The existing separate Sign Up / Log In form, reached through the existing sign-in route. It is not a new tutorial slide or a new account requirement. |

Original tour order and artwork (unchanged from release base426c3b53):

| Slide | Existing image |
| --- | --- |
| Welcome to Nova | `nova_welcome.png` |
| Your Profile | `nova_login.png` |
| Tabs | `nova_tabs.png` |
| Ask | `nova_questions.png` |
| Earn Coins | `nova_earn_coins.png` |
| Use Coins | `nova_use_coins.png` |
| Shipping (heading shortened from Checkout & Shipping) | `nova_shipping_screen.png` |
| Meet Lunis | `nova_lunis_intro.png` |

The previous large-text correction hid decorative images at fontScale ≥1.5, which made the screenshots look unlike the existing illustrated tour. That presentation choice has been corrected: ALL original artwork is rendered at normal and large text, with vertical scrolling to see it below the full copy. Nova and Lunis are not replaced, and no images were generated or edited. Dots alone yield space at large text; the spoken/visible step count remains. Full copy and Next/Finish/Back/Skip remain clear of the footer in the tested 320×568, simulated200% layout. Artwork can require a vertical scroll at large text.

## Existing presentation fixes retained

- Shorter tutorial copy explains a free Discover lesson and guest access, existing AI consent/allowance, one earned currency, and separate merchandise payment. Same eight slides and swipe structure; no new route/tab/feature.
- Vertical slide scrolling, unchanged completion key `onboarding.tutorial.done.v2` and finish destination `/`, named button/header roles, previous-step control, focused Android Back handler, inactive/decorative accessibility hiding and rotation/overscroll protection.
- Existing sign-in Email/Password, handlers, request guards, signup policy, autofill settings and destinations remain. Email is a visible native input; Next focuses the labeled password field.
- Existing Log In and Reset/Home actions sit in a fixed action area INSIDE KeyboardAvoidingView, separate from the form scroll. iOS uses padding avoidance; Android uses height avoidance; drag dismissal and safe bottom spacing are configured. These are implementation details awaiting the native tests below, not proof of device behavior.
- Actual auth validation/reset/retry logic remains unchanged. Guest Discover remains reachable without creating an account. No account/login policy, shared auth, reward/Journal persistence or feature-screen logic changed.

## Verification and its limits

Final source is on separate LOCAL branch `fix/onboarding-accessibility-20261210`, pinned base `426c3b53d6657aba4a12b7a702143029469b9b9a` (tree `4dd11753e197084700db8b1c503134d205890c1a`). Prior large-text commit `ac7328d88602662f6f021e7d03c74a63601ef4ca` is the immediate application baseline for the artwork/native-availability follow-up. The previous original local commit1fa6d4c was recovered with the exact same tree as3b731c7; neither a remote fetch nor deployment is implied by these local SHAs.

- Five Node regressions pass: real tutorial handlers, auth recovery UI, onboarding currency, safe screen chrome and web accessibility. The tutorial regression also compares the actual image references against the release-base Git source and proves the same original artwork order.
- Real screen-component browser fixture: eight before/after comparisons at320×568/100% and simulated200%; all eight tutorial title/body bounds checked against the entire footer and every clipping ancestor; original illustrations are present and scroll-reachable at200%; all action targets stay reachable. Sign-in fields fit above fixed actions at568 height; Log In/Reset/Home remain initially visible without scroll_into_view at568 AND320 height. Email→password focus, fixture error/modal/guest navigation pass; zero external requests/page errors.
- Full configured TypeScript under Node22.24.0 / TS5.9.3 with1024MB heap passes, zero diagnostics. No compiler settings, route coverage, dependencies or lockfile changed.
- Diff checks and cumulative patch application reproduce the exact delivered source tree. No actual Expo app export or native compilation/build was run in this follow-up.

These fixtures transpile/render the actual tutorial and sign-in components with local auth/router/storage/native doubles. Text scaling multiplies Text/TextInput metrics and reports fontScale=2; it is NOT native Dynamic Type/TalkBack. Image bytes are matched to their original LFS SHA256. Synthetic provider results and intercepted destinations are not real account or full native navigation evidence.

## Exact phone keyboard checklist — all still NOT RUN

Prerequisites: an already installed Expo54 / React Native0.81.5 compatible development client running THIS patched JS, with local fixtures or a proven isolated QA Auth/API/database pairing. Existing TestFlight does not contain these local edits. No new binary build/install is authorized or required for this inspection if a suitable client already exists. If it is not reachable, leave this gate blocked; do not substitute the production app or real credentials. Record device, OS, client version and actual patched source SHA first.

1. **Small phone, normal text:** open the existing Sign In screen. Tap Email, type a long synthetic email, press keyboard Next. Password must gain focus and be read as Password. Its field/caret must remain visible while the form scrolls. The OS keyboard must not cover Log In, Reset or Home; each target must remain at least48 logical units high. Capture the screen with keyboard actually open.
2. **Large text:** enable approximately200% or the largest practical accessibility text. Repeat step1 with email and secure-password keyboards. Read every label; no button text may be clipped. Log In/Reset/Home should remain above the keyboard, while the fields can scroll. Repeat portrait→landscape→portrait. At extreme sizes/landscape the whole form need not fit at once, but focused input and the action area must remain usable.
3. **Dismiss/reopen:** drag the form to dismiss on iOS. On Android press system Back once: keyboard should close before leaving the sign-in screen. Reopen the keyboard ten times, switch Email↔Password, background/resume once and verify both typed fixture values remain and no spacer/offset accumulates. Check home-indicator/notch and Android gesture/three-button navigation insets.
4. **Validation and pending/error recovery:** use local test providers only. Submit blank fields and verify existing validation is readable and does not start auth. Enter synthetic values; hold the fixture login response, double-tap Log In and ensure one request with pending/disabled controls. Return a fixture error; dismiss feedback and verify entered values, focus, keyboard and retry recover. Use a fixture reset response only—no real reset email. Check Reset still refers to the entered email and Home uses the existing route.
5. **VoiceOver/TalkBack:** navigate Email→Password→actions with the screen reader and keyboard open. Expect full names Login email, Password, Log In, Forgot Password? (visible Reset), and Back to Home (visible Home). Check disabled/busy announcements and that focus is not trapped in the keyboard, clipped form or Discord modal. Open/close that existing modal without opening the external community link.
6. **Original tour:** replay the existing Nova/Lunis tour via its existing entry/replay action. At normal and large text, verify all eight original images and copy; scroll vertically to see illustrations below large text. Next/Finish, Back and Skip must remain usable; Android Back steps backward and retains normal first-slide behavior. Rotate on step4 and retain the step. Finish/Skip must return to the same home and existing Continue as Guest must open Discover without account creation.

Still also unverified: native force-quit/restoration/expired-session behavior, actual screen-reader focus/audio, hosted auth/network pairing, complete app/browser navigation and a combined all-worker release candidate. This entry-flow lane does not certify reward/payment, Journal, Island or full release readiness.

## Download and integration notes

The current cumulative patch applies ALONE to the pinned426c3b53 base. The separate artwork/native-check follow-up patch applies only after the prior ac7328d tree. Do not apply both routes. No other workers' source was combined; startup-owned `app/index.tsx`, shared auth/navigation, reward logic and Island prototypes remain untouched.

The saved report keeps its existing Library link and is updated in place. Historical v2 screenshots intentionally show the earlier image-hiding decision; use the current packet for the corrected illustrated tutorial. Native-client availability JSON, browser captures and final check logs are included so the NOT RUN boundary is explicit.
