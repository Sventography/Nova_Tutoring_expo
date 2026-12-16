# NOVA//ARCHIVE Chapter 1 release notes

## Blind playtest

Give a fresh guest build to someone who has never seen the chapter. Keep the route below with the moderator. Say only, “Explore the app as you usually would. If something interests you, follow it and tell me what you think is happening.” Let them use the app’s own hints. Record their first discovery, prediction at each handoff, any moment they stop voluntarily, and their reason. Ask them to leave and return midway. A moderator hint ends the unaided part of that run.

After they finish or stop, ask “Whose memory was it?”, “What made you think so?”, “What did Nova choose to do?”, and “When did you most want to keep going or quit?” Capture their words, the build/platform, the point of friction and a decision about that clue. A reader can reach the ending by following instructions alone. Check whether they can also explain the chart or the rabbit and why keeping a wrong answer mattered to Nora. Leave engagement unverified until a fresh reader has actually played.

## Coherence pass: what the evidence establishes

The chapter has two linked mysteries, not a chain of passwords. The first is why N.V. needed two versions of an ordinary answer. The second is why Nova recalls events another person signed.

| Evidence | Distinct contribution | What must not be revealed yet |
| --- | --- | --- |
| Garden note and chart | The original is sixteen; the pencilled copy is seventeen. The writer expected to forget her own action. | Her identity or the source of Nova's memory |
| N.V. signature | Nova recalls the act in first person, but the surviving signature disagrees. | Whether the mismatch is coincidence |
| Rabbit repair | Independent, nonacademic evidence of the same mismatch: the signed owner and the remembered tactile detail. | Whether Nova is or is not Nora |
| Focus margin and notebook | Nora needed evidence of what she used to believe; the missing answer belongs to the chart, not a new puzzle. | The text of the missing answer |
| Contact sheet and relay | Two complementary fields locate the same discarded record: which chart survived and which version of its answer was saved. | The answer itself |
| Recovered first draft | The first answer was seventeen and was genuinely wrong. It explains why preserving the pencilled chart mattered; QUIET considered the answer expendable. | Nova's final admission |
| Session 017 | The chart and rabbit memories came from Nora's lived experience. Nova preserved the record rather than obeying cleanup. | The larger question of Nova's identity and QUIET's purpose |

A player may describe the matching fields in their own words during the archive conversation; both identifiers, the existing field-notes gate and the final deduction gate still apply. The original recovery command remains valid. The physical discovery paths remain available. The full puzzle is inside the app.

For independent playtesting, record whether the player can explain how the chart's first answer connects to the notebook, why the rabbit is independent evidence rather than another key, and why Nova chose to preserve something incorrect. A completion marker alone does not demonstrate comprehension or engagement. Do not give these answers to players before the debrief.

## Phone playthrough for testers

On a fresh guest profile, open Journal and tap **Unfold a loose page**. Other entry points include the folded note in Starlight Garden, the writing in Shop item details, the existing Last Lantern certificate hint and explicit Ask phrases. No purchase, QR, external account, AI credit or time limit is required.

1. Read the first page and choose **Leave for later**. Reopen the app and use tutoring normally. No later page should appear. Open **Journal → Clues** and choose **Resume the trail**. A player who picked **Follow the clue** can pause from the trail at any point.
2. Hold the charts to the light and slide them apart. The outlined star follows the copy. Trace the signature and ask about the rabbit next to it.
3. Read Nova’s prediction before the inventory label. Compare the folded ear, the initials and the little star. The label names the practice book. Its margin repeats the instruction to keep the marked item.
4. Explain what a correction alone would lose. Open the Library notebook. Its second attempt is the original chart problem. Ask about the missing page, then use the name of the light from the first clue to find the folder.
5. Open Lantern Field Notes. Pair the frame kept in pencil (17, UNERASED) with the relay’s label for the crossed-out page (FIRST DRAFT). Try a wrong frame and then a wrong label. Feedback should preserve the other choice. Restoring the page alone must leave the chapter open.
6. Connect the pencil and the knot to N.V. After Session 017, replay the ending and check that the same 15 Garden-route documents appear once each in red handwriting. Optional prologue discoveries can increase that count. Clues remain device-local, scoped to the guest or signed-in profile. The player’s study notes remain separate.

### Other paths to check

- Inspect Star Trail in the Shop. Read the initials of each word across the three paragraphs. The phrase “She was here first” leads back to the Garden. Inspect the lantern to reach the same note. Browsing merchandise alone must leave the Journal unchanged.
- For Island play, ask what the writer counted. Place the telescope near a lantern, inspect it, and ask who signed the chart. Ask who N.V. was, then check the white bunny’s inventory label in the Shop or ask Nova to read the rabbit label. Continue in Focus Practice and the Island Library. Reopen the trail after each discovery to confirm both routes agree.
- Ask Nova accepts the original recovery phrase and the deduction after the corresponding discoveries. Try ordinary questions about stars, rabbits, memory and wrong answers before and after playing. Check that the archive stays out of study conversations.
- The phone route closes the story locally. If the existing server verification feature is enabled, a signed-in player can ask Nova to replay Session 017 to start the separate verification flow. Guest imports and local completion never grant entitlements. The optional certificate leads to the same free Lantern note. The collector castle and its serial verification stay separate.
- Try large text, narrow screens, TalkBack and VoiceOver. Check that the chart has a spoken equivalent, the three Island documents scroll and close, and the final transcript is readable after a restart. Confirm phone behavior in native builds before release.

Run `node scripts/test-lantern-side-quest.cjs` and `node scripts/test-archive-conversation.cjs` for offline checks of the touch and typed routes. These use synthetic profile data.

## Release verification

1. Play the complete route on a fresh web profile, an iPhone build, and an Android build. On phones, verify return from field notes, large text, Shop tap and optional long-press, the original 3D telescope interaction, and scanner-to-certificate routing.
2. In an isolated database, apply the First Twenty migration. Enable `NOVA_ARCHIVE_REWARDS_ENABLED=true` on the matching test backend. Play through with signed-out and signed-in testers. Replaying Session 017 while signed in should claim once or show the previous receipt. Test accounts 20 and 21 and confirm the twenty-first completion still closes the story without a reward. Verify the balance updates in the app, the First Twenty badge shows in Achievements, and the Seventeenth Star can be placed, saved and reopened in the Island. Switch to another account and verify those awards are private. Apply the owner-read migration alongside the completion migration.
3. Run the collector checks using the existing staging QR workflow, including invalid, already claimed, and non-017 cases. Keep real QR grant switches and archive reward switches independent. The story works with both switches closed.
4. After these checks, ship the matching web and native release and the backend using the intended environments. The new reward database function is callable by the backend role only. Keep the production reward flag off until the corresponding migration and tests pass there.

Run `node scripts/test-archive-conversation.cjs` for the in-app sequence. It uses the actual clue matcher and serial storage state with a mocked storage adapter.
