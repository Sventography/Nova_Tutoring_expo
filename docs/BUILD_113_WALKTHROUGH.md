# Build 113 walkthrough follow-up

December 16, 2026 · Nova Tutoring 2.0 · Test branch only

This branch starts at [the Build 113 source](https://github.com/Sventography/Nova_Tutoring_expo/commit/c5971a6c54f772a4fb12a175a0b48f07f6bb9d3c). The build number is unchanged. No TestFlight upload, release merge, production deployment, database migration, purchase or vendor order was made. Hold the launch until the crash, backend and store checks below are resolved.

## Findings from the iPhone session

All times are Eastern on December 16. These are server observations. They cannot show what appeared on the phone.

| Time | Observation | What remains open |
| --- | --- | --- |
| 2:41 a.m. | Following consent, Discover feedback returned 404. The [deployed server](https://github.com/Sventography/Nova_Tutoring_expo/blob/d9b67f774b0e50db768857122c554feee45705f2/server/server.py) lacks the feedback route. | Test the matching server in staging with permission granted and withdrawn, an exhausted allowance and a missing route. |
| 2:52–2:53 a.m. | Two transcriptions returned 503. The next transcription and Ask request returned 200. | Verify that the reply reaches the screen. Reproduce a reply failure after a successful transcription and retry without uploading the audio again. |
| 2:55–2:56 a.m. | Three quiz starts returned 400. All 203 client topics match the inspected 4,060-question bank. | The rejected payload was unavailable. Test invalid starts, expired sessions, offline retry and restoring an active attempt without losing answers. |
| Near the end | A crash was reported near My Companions and Pink Dawn. The last action and crash trace are unknown. A burst of successful friendship requests was visible. | Capture a symbolicated crash log or iOS memory termination report. Repeat the interaction sequence below. The request burst alone does not establish the cause. |

## Two answers from the existing app

**Discovery Islands can appear immediately.** Open My Island → Visit my Island interest garden. Enable personalization and choose up to three interests. Return to My Island → Explore districts → Visit district shore. With “Adapt to my voluntary discoveries” enabled, marking “I explored this for myself” can fill unselected slots. Exhibit growth uses overall Island levels 3, 6 and 10. Subject-day thresholds, expanding bridge-connected islands, anatomy and Wellness remain future proposals.

**Owned legendary powers stack even when inactive.** For the tested Astral Nova and Aetherwyrm combination, a correct riddle starts at 2 coins. Multiplying by 1.5 and then 1.2 gives 4 after rounding. The two-correct bonus starts at 10 plus 5. The same multipliers with rounding after each step give 23 and then 28. The expected total is 4 + 4 + 28 = 36 before debt adjustments. Confirm the wallet receipt on the test account.

## Device checklist

Use a clean install and an upgraded test account. Keep production data and purchases out of testing. Each item below remains open for native verification.

- [ ] **Parent Corner.** With no PIN, verify the account password, enter and confirm a new PIN, then relock. Check a mismatch, a wrong password, a previously set PIN, an offline return, an unavailable PIN lookup, account switching and Forgot PIN. Password verification proves access to the account. Independent guardian identity verification remains outside this flow.
- [ ] **Discover.** Skip and replay the tour. Bookmark and reopen a lesson via My learning journey. Check that the Journal needs its own save. Try “bigger,” “the shadow will get bigger,” a longer answer, the reverse prediction and “I’m not sure.” Drag the bunny in step 4. With the light and wall fixed, moving the bunny toward the light should enlarge the shadow. Switch haze from None to Strong in Create Depth Using Color. Confirm the mountains stay in place.
- [ ] **Completion.** Finish a lesson without Explore Practice. Practice remains optional, ungraded and unrewarded. Try a double tap, lost response, retry, replay, account switch and restart. Compare the header and Shop after each. The test choice is **5 coins once per lesson** per guest wallet or signed-in account. Guest progress stays on the device. Signed-in awards require the reviewed [pending SQL](../supabase/pending-review/20261216090000_discovery_lesson_rewards.sql), the matching backend and its disabled-by-default lesson flag. A first completion is self-reported and restricted to the catalog. Review this trust model before activation.
- [ ] **Lighting.** Inspect eye reflections and shadows while changing the key light’s direction and height, fill and reflector. Compare with the ad and check memory and frame rate on repeat entry. The interactive portrait uses a lighter mesh from the original Blender model. Real-time lighting can differ from the ad render.
- [ ] **Music.** Try individual strings, a swipe in both directions, three tunings, major and minor, and three simultaneous piano keys. Compare C–E–G with C–E♭–G. Test the silent switch, headphones, interrupted playback and returning from Ask voice. The piano uses shaded, beveled keys.
- [ ] **Companions and Island.** Switch Pink Dawn on, open My Companions, drag in Ask, switch through Discover and Flashcards, then move back the other way. Pinch, resize, tap, hold, switch companion, select No companion and reopen. Verify readability in each theme and test gentle joystick movement at the center. Repeat rapidly while checking memory, network requests and account separation. Reactions continue when friendship reaches its 10-point daily or 120-point total cap. Friendship for the six legendary companions is device-local.
- [ ] **Riddles.** Accept promise, heart, law and vow for the ambiguous clue. Test two correct, one correct and none correct. Check one immediate completion message, prompt removal of completed riddles and a dismissing reminder. With both powers and no debt, a wallet starting at 100 should show 104, 108 and finally 136. The second answer and shower are separate presentations of one wallet change. Test backgrounding, reduced motion, interrupted animations and retry.
- [ ] **Other rewards.** Compare every receipt with the spendable balance. Test daily quests, streaks, achievements, Night Studio, eligible guest certificates and events, and Archive in a permitted test environment. Timed quiz rewards are grouped at the end to keep questions playable. A missing, inconsistent or duplicate receipt may suppress the animation. No celebration writes to the wallet.

## Shop and payments

The [backend configuration endpoint](https://nove-tutoring-backend.onrender.com/api/merch/config) showed Stripe configuration and a webhook secret. Checkout and app checkout were off. Printful lacked an API key, store ID and webhook secret. Its fulfillment and auto-confirm controls were off. This does not verify live payment mode, stock or successful fulfillment.

- Ten active non-plushie catalog rows matched client prices. The existing keychain is $30. The proposed three designs use that same price. The six pillow combinations use $55, $59 and $69 by size. Missing live entries include these pillows, 12 apparel color SKUs, three keychain designs and the separate $39.99 lantern keychain. Verify each before sale.
- Seven plushie rows were still active in the inspected database. The test client and server block plushie purchases. Reconcile the database before release and keep the original designs visible as Coming soon.
- All 138 print mapping template rows are inactive. Of those, 62 lack vendor IDs and approved production files are outstanding. The inspected database lacked the expected mapping table. Follow the [variant review](../supabase/pending-review/MERCH_VARIANTS.md) and check supplier stock, exact artwork, color, size, address, shipping, tax, discount, callback retry and fulfillment in isolation. Test manual stock separately for keychains.
- The local selection set contains 41 phone models across Apple and Samsung. Completeness against a current supplier catalog remains open. Check artwork and framing for phone cases, outer-leg sweatpants, hats and stationery. Check both sides and all colors up to 3XL on tees and hoodies. The tee views are labeled illustrations. Matching photography for every color remains outstanding.
- Use Stripe for physical goods, with eligible card or wallet methods configured and verified separately. Keep purchased digital coins and in-app unlocks on Apple In-App Purchase or Google Play Billing by default. Review any storefront-specific exception before use. See [Apple guidelines, sections 3.1.1 and 3.1.3(e)](https://developer.apple.com/app-store/review/guidelines/#goods-and-services-outside-of-the-app), [Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en) and [Stripe mobile payments](https://docs.stripe.com/payments/mobile).

## Verification record

- 18 app test scripts passed in the available source and asset fixtures. All 100 lesson screens rendered in isolated checks. Browser previews exercised the tour, shadow activity, portrait, instrument gestures and separate riddle transfers. Auth and wallet interactions in previews were simulated.
- 47 isolated Python tests passed across discovery feedback, answer notes, wallet routes and merchandise checkout. Flask CORS middleware was stubbed. External services were simulated. The merchandise fixtures checked 141 selections, including six pillow combinations. These checks do not prove fulfillment.
- Disposable PostgreSQL tests ran against both the current and proposed wallet helper definitions. A simulated debt trigger absorbed three of five coins. Only two were reported. Tests covered permissions, separate users, a duplicate request, an invalid lesson, ledger records and deletion with a cascading test schema. [The rollback-only test](../supabase/pending-review/test-discovery-rewards.sql) requires two fresh synthetic profiles. The merchandise SQL test also passed in isolation.
- The partial local checkout used cached dependencies. TypeScript stopped on missing `expo-speech` in `app/_lib/askVoice.ts`. The package is declared in `package.json`. Repeat a clean installation, project-wide typecheck and native build in the complete app environment before TestFlight.
