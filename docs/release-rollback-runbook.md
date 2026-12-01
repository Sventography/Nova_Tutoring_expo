# Nova Tutoring release and rollback runbook

This runbook applies to the integrated candidate. It is a release procedure, not approval to deploy. Do not run production steps until the owner authorizes the exact commit and all release gates pass.

## Stage and verify

1. Record the candidate commit SHA, PR, Vercel deployment, Render service/deploy, Supabase project reference, migration version and Expo build profile in the release ticket. Keep one SHA across web, backend and native builds.
2. Create or select an isolated Supabase staging project. Configure only that project's URL and public anon key in Vercel Preview. Point preview builds at the isolated Render backend. Do not let missing preview variables fall back to production. Use synthetic accounts and data.
3. Apply migrations to staging in timestamp order using the authorized Supabase migration pipeline. Inspect the target project reference before applying. Run the migration and PostgreSQL regression suites, then exercise registration gates, consent, account deletion and owner isolation against staging.
4. Export and deploy a protected Vercel Preview and matching Render staging service. Complete browser checks at desktop and mobile sizes, direct route refreshes and authentication callbacks. Confirm the Vercel and Render logs refer to the candidate SHA.
5. For iOS, use the approved EAS profile and build budget, verify the signed artifact and privacy manifest, test with Apple sandbox accounts, and keep App Store submission as a separate owner-approved action.

## Production release

1. Obtain written owner authorization naming the SHA, target environment, migration set, rollout window and rollback operator. Confirm the prior healthy Vercel deployment, Render deployment, shipped iOS version and current Supabase backup/restore point.
2. Confirm the production Supabase URL, Render backend URL, auth redirect allowlist and Vercel environment variables without copying secrets into logs or this repository. Verify the reviewed SHA and migration state immediately before acting.
3. Apply only the reviewed, forward-compatible migrations with the authorized Supabase pipeline. For this candidate, apply the profile identity/avatar migration only after reviewing its profile trigger, `avatar_key` grant, private bucket and owner-folder RLS policies on staging. Do not remove existing customer data as a rollback mechanism.
4. Promote the reviewed Vercel deployment and deploy the matching Render commit under the normal health checks. Observe startup, authentication, server errors and privacy/eligibility enforcement before widening traffic or releasing the native binary.
5. Stop rollout if a health check, sign-in, account isolation, deletion, consent, purchase safeguard or user-facing route fails. Preserve the failing SHA and logs with secrets and user content redacted.

## Rollback

1. Assign one operator to stop further promotions and pause auto-deploys for the affected service so a new push cannot immediately restore the failed version.
2. For a web regression, use Vercel's production rollback or promote the recorded last-known-good immutable deployment. Recheck the production domain, direct routes and sign-in. Record the restored deployment ID and SHA.
3. For a Render backend regression, roll the service back to the recorded last-known-good deploy and confirm health checks, authentication and API behavior. Confirm auto-deploy behavior before resuming it.
4. Treat Supabase changes separately from code. Do not assume reverting the app reverses schema changes. Prefer a reviewed forward-fix migration that remains compatible with the restored app. If data or access was affected, stop writes to the affected feature and use the database incident/restore procedure with the database owner; never improvise destructive SQL or migration-history repair.
5. For an iOS release, halt phased release or pause availability in App Store Connect and prepare a corrected build. Installed binaries cannot be remotely rolled back to an earlier version; keep server-side privacy and authorization safeguards active while the fix is reviewed.
6. Verify the restored web and backend using the same smoke checks, document customer impact and follow-up fixes, then resume deploy automation only after the release owner approves.

Vercel and Render support selecting a prior deployment for rollback. Supabase migrations are recorded per database; a deployed schema change needs an explicit compatible repair plan. References: [Vercel production rollback](https://vercel.com/docs/deployments/rollback-production-deployment), [Render rollbacks](https://render.com/docs/rollbacks), and [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations).
