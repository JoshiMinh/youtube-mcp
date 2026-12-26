# Self-hosting

The same application can run on Vercel or any Node.js host with PostgreSQL. Use the repository’s exact lockfile. A self-hosted deployment uses its operator’s Google project, not another application’s credentials.

## Server environment

| Variable | Purpose |
| --- | --- |
| APP_URL | Stable HTTPS origin, without a path or trailing slash |
| DATABASE_URL | Dedicated PostgreSQL connection string; use verified TLS remotely |
| BETTER_AUTH_SECRET | High-entropy auth/encryption secret, at least 32 characters |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Web OAuth client in your dedicated Google project |
| GOOGLE_API_KEY | Optional restricted key for public search only |
| TOKEN_ENCRYPTION_KEY | Exactly 32 random bytes, base64 encoded |
| CRON_SECRET | Independent high-entropy maintenance authentication secret |
| PILOT_EMAILS | Comma-separated invited Google emails |
| OPERATOR_EMAIL | Published privacy contact; required to enable account access |
| DEPLOYMENT_MODE | `self-hosted` for operator BYOK or `managed` |
| USER_SEARCH_LIMIT / USER_GENERAL_LIMIT | Per-user daily safeguards |
| PROJECT_SEARCH_LIMIT / PROJECT_GENERAL_LIMIT | Global daily safeguards |

No variable containing secrets should use a `NEXT_PUBLIC_` prefix. `APP_URL` and the support email are intentionally public metadata. Restrict API keys to the required API and suitable server restrictions where available. Changing Google OAuth credentials requires users to reconnect.

## Database

Run auth migrations first using `npm run db:auth`, then `npm run db:migrate`. Use a migration owner separately from an application role when operating production. Application tables include RLS owner policies; database owners bypass RLS, so repository ownership predicates are always enforced. To enable defense in depth, grant a non-owner runtime role the required table/sequence permissions; auth tables use the library’s adapter and app-owned tables run inside `owned()` transactions with `app.user_id` set.

The maintenance route requires a privileged database role for cross-user cleanup; if using a non-owner runtime role, provision a separate tightly scoped maintenance connection and adjust the maintenance repository before enabling scheduled cleanup. The initial single-owner database setup relies on explicit owner predicates and composite foreign keys.

Keep backups encrypted and choose retention that can honor deletion requests. The free pilot does not promise managed backups or continuous availability.

## Vercel

1. Import the public GitHub repository as a Next.js project on an eligible free Hobby account.
2. Set environment variables securely in the dashboard. Do not put production Google credentials in untrusted previews.
3. Provision a free PostgreSQL integration, review its terms, and connect it to the project.
4. Pull environment variables locally without printing values; run migrations.
5. Deploy. Register final Google callbacks exactly. Ensure production is publicly reachable without Vercel SSO in front of `/mcp` or discovery routes; app OAuth provides account security.
6. Verify the daily maintenance schedule, Google callbacks, and MCP discovery. Configure operator monitoring for cleanup failures.

Production and local development should use separate databases and secrets. Free-tier limits can suspend service; this repository does not authorize paid upgrades. Hobby eligibility must be checked for your use case.

## Other hosts

Use `npm run build` then `npm start`, a stable HTTPS reverse proxy, and a daily scheduler calling `/api/maintenance` with the bearer secret. Keep the application URL, origin header handling, callbacks, and OAuth discovery consistent. No permanent SSE connection, external queue, or platform-specific runtime is required.

## Verification before inviting users

Follow `docs/acceptance.md`. Publish accurate privacy/terms pages and operator details. Verify supported Google scopes and any required Google app verification. Google Testing users may need to reconnect after seven days.
