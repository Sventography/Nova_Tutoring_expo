# Brainteasers review · Pass 10

Brainteasers offers two daily riddles with typed answers. Guest answers use the bundled riddles and on-device progress, while signed-in answers use the existing verification path. The screen shows daily progress, answer feedback, and completion.

| Finding and proposed change | Effort | Performance impact |
|---|---|---|
| Remaining count subtracts a submitted answer twice. Use the existing remaining count for both labels and completion. | Easy | Removes redundant state and renders |
| Keyboard Done bypasses the empty-answer button guard. Share one eligibility check and reject whitespace. | Easy | Small string check and no extra data work |
| Fixed layout can clip longer riddles above the keyboard. Make the existing content scroll and name the controls. | Easy | Static layout and accessibility props |
| Offline feedback implies an automatic resend and failed verification claims coins stayed unchanged. Give accurate recovery instructions. | Easy | Copy only |
| Recover signed-in and guest interrupted submissions across restart. | Medium | Requires coordinated wallet, cache, and replay tests |

[Issue #11](https://github.com/Sventography/Nova_Tutoring_expo/issues/11) and open PRs were checked at the start. PRs #38 and #39 are already represented in the pinned source for this screen. Draft [PR #43](https://github.com/Sventography/Nova_Tutoring_expo/pull/43) independently changes the header and completion branch for Riddle Duel. Review those hunks together if both patches are picked up. This branch edits the existing daily flow only.

Resume commit `2f3de0e7fc841a89e00d4aea05a4dd42518bf8d8` on `polish/existing-screens-20261210`. App file `app/(tabs)/brainteasers.tsx`.

| Commit | Change | Test on the existing screen |
|---|---|---|
| `c716f6d` | Show answered and remaining counts from daily progress. Treat zero remaining as complete. | Submit the first answer on a fixture day. Expect “1 of 2 answered” and “1 left today”. Reopen a completed day and expect the completion message. |
| `6ea6578` | Apply the same validation to the button and keyboard. | Press Done with an empty answer or spaces. Verify the riddle and count stay put. Send a valid answer through each control in separate fixture runs. |
| `fe6a2cb` | Scroll long content and label the input and button. | On a small phone at large text, open the keyboard and scroll to both the long question and Submit answer, then repeat with a screen reader. |
| `1dd0230` | Describe connection failures and manual retry accurately. | Interrupt the connection after typing. Confirm the draft is still visible and the message asks you to reconnect and submit again. |

Four mounted-screen fixtures passed. Three fail on the previous source and reproduce the incorrect remaining count, missing completion view, and whitespace submission reaching the verification mock. The fourth covers manual retry feedback and draft retention with mocked failures.

Run `node --test --test-name-pattern="^brainteasers " scripts/test-brainteasers-focus-session.cjs` from the repository with its current dependencies. Native keyboard scroll, large text, and spoken feedback need a phone check. Guest progress after restart, account switching, submission replay, and wallet behavior still need their respective integration checks. The draft Duel PR shares the header and completion lines. The individual patch applies to the pinned source `426c3b5`.
