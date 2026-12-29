# Self-hosting

Run this Next.js application on Vercel or another Node.js host with a dedicated Cloud Firestore Standard database. Your deployment uses your own Google project and OAuth credentials. Firebase Authentication and Firebase App Hosting are not required.

## Server environment

| Variable                                     | Purpose                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| APP_URL                                      | Stable HTTPS origin, without a path or trailing slash                                               |
| FIREBASE_PROJECT_ID                          | Dedicated Firebase / Google Cloud project ID                                                        |
| FIREBASE_SERVICE_ACCOUNT_JSON                | Secret JSON credential for a dedicated runtime identity with `roles/datastore.user` on that project |
| BETTER_AUTH_SECRET                           | Independent random auth/encryption secret, at least 32 characters                                   |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET      | Web OAuth client in your dedicated Google project                                                   |
| GOOGLE_API_KEY                               | Optional restricted API key for public search only                                                  |
| TOKEN_ENCRYPTION_KEY                         | Exactly 32 random bytes, base64 encoded                                                             |
| CRON_SECRET                                  | Independent random maintenance bearer secret                                                        |
| PILOT_EMAILS                                 | Comma-separated invited Google emails                                                               |
| OPERATOR_EMAIL                               | Published privacy contact; required to enable account access                                        |
| DEPLOYMENT_MODE                              | `self-hosted` for operator BYOK or `managed`                                                        |
| USER_SEARCH_LIMIT / USER_GENERAL_LIMIT       | Per-user daily safeguards                                                                           |
| PROJECT_SEARCH_LIMIT / PROJECT_GENERAL_LIMIT | Global daily safeguards                                                                             |

Set all variables in Vercel's server environment. For `FIREBASE_SERVICE_ACCOUNT_JSON`, paste the complete JSON object as one secret value; do not upload a credential file to GitHub. Local `.env.local` can contain a single-quoted JSON value on one line. Never prefix secrets with `NEXT_PUBLIC_`. Rotate a compromised key immediately and revoke the old key in IAM after replacing it.

On Google-hosted infrastructure, application default credentials can be used instead with an attached least-privilege identity and `FIREBASE_USE_ADC=true`. For local ADC, `GOOGLE_APPLICATION_CREDENTIALS` points to a protected file outside the repository. Never set `FIRESTORE_EMULATOR_HOST` in production.

## Firebase setup

1. Create a separate Firebase project. Stay on Spark with billing disabled for the free pilot. Create the `(default)` Cloud Firestore database in **Standard** edition and choose a nearby region. The checked-in default region is `us-east4`; change `firebase.json` before provisioning a different region.
2. Sign in with `pnpm exec firebase login`. From this repository, deploy server-only rules and index exclusions with `pnpm exec firebase deploy --only firestore --project YOUR_PROJECT_ID`.
3. Create a dedicated service account. Grant **Cloud Datastore User** (`roles/datastore.user`) only on this project. Create its JSON key and store it directly in Vercel's secret environment. Do not grant Owner, Editor, or IAM administration to the runtime identity.
4. Set `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON`. There are no SQL migrations. Better Auth and the application create their records as needed.
5. Use the emulator for tests, not your production database. Install Java 25 and run `pnpm test`. Tests require `FIRESTORE_EMULATOR_HOST` and use demo project IDs.

The deny-all Firestore rules block direct browser/mobile access, even for authenticated users. Admin SDK bypasses rules; application ownership checks remain mandatory. Index exclusions keep encrypted tokens and large job/preview payloads out of indexes. Avoid removing the indexed owner, job, connection, and cleanup timestamp fields. Operator CLI credentials are separate from the restricted runtime identity.

Spark has daily read/write/delete limits and storage limits. Jobs pause on errors and retain checkpoints; clients must resume deliberately. Authentication and cleanup also depend on Firestore availability. No automatic upgrades, paid TTL, Cloud Functions, or paid backups are configured. Monitor quota and the `app_maintenance/daily` timestamp; stop invitations if cleanup cannot run. Free tiers do not promise continuous service or managed recovery.

## Google and Vercel setup

1. Import the public repository as a Next.js project on an eligible Vercel Hobby account. The Deploy button clones and deploys the app; it cannot provision Google consent or authorize accounts. Set `ENABLE_EXPERIMENTAL_COREPACK=1` in the project's environment variables so the build uses the pnpm version pinned in `package.json`.
2. Enable YouTube Data API v3 and optionally YouTube Analytics API in your project. Configure the consent screen, required scopes, and invited test users. Create a **Web application** OAuth client.
3. Register exact callbacks: `https://YOUR-ORIGIN/api/auth/callback/google` and `https://YOUR-ORIGIN/api/google/callback`.
4. Set the server variables above, using separate random auth, token encryption, and cron secrets. Set `DEPLOYMENT_MODE=self-hosted`, invited emails, and your public privacy contact. Keep production credentials out of untrusted preview deployments.
5. Deploy and verify OAuth discovery and `/mcp`. Remote assistant clients need public HTTPS access to these routes; Vercel deployment protection must be configured by the project owner, while application OAuth protects account data.
6. Verify daily `/api/maintenance` execution. Vercel cron sends `CRON_SECRET` automatically. Review failures and quota before inviting additional users.

Google Testing can require reconnection after seven days. Verification and directory submission have separate requirements. An API key alone cannot access private data, make writes, or request creator analytics. Changing Google credentials requires reconnection.

## Other hosts

Use `pnpm build` then `pnpm start`, a stable HTTPS reverse proxy, and a daily scheduler calling `/api/maintenance` with `Authorization: Bearer CRON_SECRET`. Configure your origin, Google callbacks and OAuth metadata consistently. Keep credentials in a secret manager and use separate development/production projects.

Complete [acceptance checks](ACCEPTANCE.md) before calling an instance ready. Review Google policies and Vercel Hobby eligibility for your use case. This repository never authorizes a paid upgrade.
