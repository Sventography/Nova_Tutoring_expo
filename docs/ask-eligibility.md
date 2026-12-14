# Ask eligibility — decision still required

Build 107's Ask screen blocks before the server. On December 9, production Auth had **0 of 24** users with `app_metadata.nova_ai_eligible` set to boolean `true`, and `public.nova_ai_consents` had **0 rows**. The client treats a missing flag as "not eligible" and hides **Allow sharing with OpenAI**. The question never reaches Render. The backend already has an OpenAI key and no AI-off switch. The registration-trigger change and the wallet migration do not read or write this flag.

This change does **not** turn online tutoring on for those 24 accounts. The app has no date of birth and no parent approval for Ask, so opening the flag for every signed-in user would include unverified and minor accounts.

## What Eric needs to decide

Pick one. The code will not pick it.

1. **Enable one account at a time** after you decide that account may send questions to OpenAI. Use the script below. Start with a single test account if you want to try Ask yourself.
2. **Leave every account off** until there is a real age or parent check. That check does not exist today. Adding one is a separate change.
3. **Do not enable all accounts at once.** There is no bulk command on purpose.

Enabling an account is a statement that this sign-in may use online tutoring. Consent is a second step the person still has to accept in Ask. Either step alone does not send a question.

## Grant or revoke one account

Dry run (no network, no write):

```sh
python3 scripts/grant-ask-eligibility.py --user-id <auth-user-uuid>
```

Write, only when the decision above is made for that UUID. This uses the Auth admin API and must not be pointed at production until then:

```sh
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
  python3 scripts/grant-ask-eligibility.py --user-id <auth-user-uuid> --apply
```

Revoke the same way with `--revoke`. The script copies existing `app_metadata` and changes only `nova_ai_eligible`. It refuses a missing UUID, a missing service key, and any request without `--apply`.

Build 107 reads the flag from the cached sign-in token. After a write, that person signs out and back in (or waits for the token to refresh). **Allow sharing with OpenAI** is under **AI privacy**. The next app build also asks the server, so a freshly granted flag works even when the saved token is old, and an account that is still off sees what to do next instead of one combined error.

## What the person sees

| Situation | What Ask does |
| --- | --- |
| Not signed in | Same local-learning message as before. No consent button. |
| Signed in, flag not true | Says online tutoring is not turned on for this account, and that it has to be enabled first. Then they reopen Ask and allow sharing. No way to switch it on themselves. |
| Flag true, sharing not allowed | **Turn on online tutoring** opens the disclosure. **Allow sharing with OpenAI** saves consent. |
| Flag true and sharing allowed | The question can go to the server. |
| Privacy check cannot reach the server | **Try AI privacy again.** The question is not sent. |
