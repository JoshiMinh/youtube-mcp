# YouTube MCP

An open-source, multi-user YouTube MCP server built with Next.js and TypeScript. Connect ChatGPT, Claude, or another compatible assistant using Streamable HTTP and individual OAuth authorization.

**Status:** initial pilot implementation. Real Google and MCP client acceptance tests require configured accounts. Never treat a setup-only deployment as a connected YouTube service.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJoshiMinh%2Fyoutube-mcp&project-name=youtube-mcp&repository-name=youtube-mcp&env=APP_URL,FIREBASE_PROJECT_ID,FIREBASE_SERVICE_ACCOUNT_JSON,BETTER_AUTH_SECRET,GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET,TOKEN_ENCRYPTION_KEY,CRON_SECRET,PILOT_EMAILS,OPERATOR_EMAIL&envDescription=Configure%20your%20Google%20project%20and%20Cloud%20Firestore%20database.%20All%20secrets%20are%20server-only.&envLink=https%3A%2F%2Fgithub.com%2FJoshiMinh%2Fyoutube-mcp%2Fblob%2Fmain%2Fdocs%2Fself-hosting.md)

## Capabilities

- Search videos, channels, and playlists; retrieve metadata and public statistics.
- Read and manage playlists, subscriptions, likes, comments, and supported channel-owner analytics.
- Preview sorting, deduplication, and merges into new private playlists.
- Approve destructive, bulk, and public changes in the dashboard.
- Pause jobs at quota limits and resume manually with saved progress.
- Monitor service usage estimates and reduce/revoke account permissions.

No scraping, media downloads, built-in LLM, Watch History, Watch Later, or YouTube Music library API. Directory publication is optional and not guaranteed.

## Run your own instance

Requires Node.js 22.13+ (Node 24 recommended), npm, a dedicated Cloud Firestore Standard database on Spark, a Google Cloud project, and a Vercel account if deploying there. Use a dedicated database.

1. Clone this repository and run `npm ci`.
2. Copy `.env.example` to `.env.local`. Fill server variables. Never commit this file.
3. Enable YouTube Data API v3 and, if needed, YouTube Analytics API in one Google project.
4. Configure the Google consent screen and Web application OAuth client. Add exact callbacks:
   - `https://YOUR-ORIGIN/api/auth/callback/google` — account sign-in.
   - `https://YOUR-ORIGIN/api/google/callback` — YouTube access.
5. Set `APP_URL` to the exact origin, `DEPLOYMENT_MODE=self-hosted`, `PILOT_EMAILS` to a comma-separated allowlist, and `OPERATOR_EMAIL` to your privacy contact. In Google Testing, also add your test users there.
6. Generate separate random secrets. Set `BETTER_AUTH_SECRET` and `CRON_SECRET` to at least 32 random bytes encoded as base64url; `TOKEN_ENCRYPTION_KEY` must be exactly 32 random bytes encoded as base64. Use your secret manager or local tooling and keep values out of chat and logs.
7. Create the default Firestore Standard database in your Firebase project, deploy `firestore.rules` and `firestore.indexes.json`, and configure a dedicated runtime service account with `roles/datastore.user`. Set `FIREBASE_PROJECT_ID` and the server-only `FIREBASE_SERVICE_ACCOUNT_JSON`. See self-hosting for exact steps.
8. Run `npm run build` and `npm start`, or deploy on Vercel. Register the final origin before testing OAuth.

For a Vercel project, link it and provision/pull environment variables **before** the development server. Store production secrets in Vercel. A deploy button cannot create your consent screen, accept provider terms, or authorize a Google account.

## Connect an assistant

Use `https://YOUR-ORIGIN/mcp`, Streamable HTTP, and OAuth. Follow `/connect`, `/docs`, `/llms.txt`, or `/setup.md` on your instance. Each user signs in individually. There are no account secrets in the URL.

Start with `youtube_get_connection_status`, then `youtube_list_playlists`. A mutation returning `approval_required` includes a review URL. The owner approves in the dashboard before `youtube_start_operation` can execute it.

## Credential modes

Hosted pilot: managed Google credentials and per-user quotas. Self-hosted BYOK: the operator supplies their own Google project’s API key and OAuth credentials as server environment variables. An API key alone does not authorize private reads, writes, or analytics. Hosted per-user credential pooling is not implemented; it needs Google policy clarification.

## Safety and quotas

All data access checks token issuer/audience, current consent, invitation, ownership, app scope, and Google permissions. Google tokens are encrypted with AES-256-GCM; account identity tokens use Better Auth encryption. Never reuse secrets or enable browser-readable secret variables.

Pilot defaults: 5 search calls and 1,000 general units per user per Pacific day; global guards at 90 search calls and 9,000 general units. Google’s actual project settings are authoritative. Limits and cost mappings must be reviewed when API policies change.

Writes may partially complete. A lost write response stops a job for review. Automatic reconciliation/retry of uncertain writes is deliberately blocked in this pilot: inspect the resource and make a fresh approved plan. Merges preserve sources. Jobs cap at 2,000 changes; previews at 2,000 items per source. Approvals expire after 24 hours; stale jobs need a new preview.

The daily `/api/maintenance` task requires `Authorization: Bearer CRON_SECRET`. Vercel cron supplies this automatically. Monitor failures; do not operate a data-retaining instance with cleanup disabled. Expired approvals cannot execute even before cleanup.

## Development checks

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Database and access-rule tests run against the official Firestore emulator (Java 25 required). Browser tests use an unconfigured local instance and do not perform Google writes. Live client tests must use controlled test playlists and separate invited test accounts.

## Project layout

`src/app` contains the interface and HTTP routes. `src/server` contains authentication, official API adapters, tool registry, quotas, approvals, and jobs. `firestore.rules` denies all direct client access; `firestore.indexes.json` excludes sensitive document payloads from indexes. Better Auth persists through a Firestore adapter; no SQL migration is required. `docs` contains deployment, architecture, policies, and acceptance instructions.

See [self-hosting](docs/self-hosting.md), [security](SECURITY.md), [architecture](docs/architecture.md), and [acceptance checks](docs/acceptance.md). MIT licensed. Independent project; not affiliated with Google, YouTube, OpenAI, or Anthropic.
