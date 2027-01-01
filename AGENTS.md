<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# YouTube MCP

## Project guidance

- This is an owner-only Next.js MCP server. Use Node 24 and the pnpm version pinned in `package.json`.
- Keep Google credentials server-side. Never print secrets, private account data, or unredacted logs.
- Use official YouTube APIs. Avoid scraping, arbitrary URL fetching, token passthrough, and embedded LLMs.
- Require explicit user intent for writes. Authorized writes start immediately. Preserve ownership and scope checks.
- Keep unfinished checkpoints for at most 48 hours. Remove completed operation data and avoid storing activity history.
- Never blindly retry a write with an unknown outcome. Check YouTube and report uncertainty when reconciliation is inconclusive.

## Architecture and security

The dashboard, OAuth provider, and Streamable HTTP endpoint share one application. The MCP endpoint is `/mcp`. Better Auth issues connector tokens, while Google credentials remain on the server. The owner is identified by the configured verified email. Tool scopes and owned connections are checked on each request.

Firestore stores authentication data, encrypted Google tokens, connection settings, and temporary work checkpoints. Client rules deny direct access. The Admin SDK bypasses those rules, so enforce ownership in application queries and transactions. Use transactions for leases and idempotency. Scheduled maintenance clears expired checkpoints and legacy activity.

Google token encryption uses AES-256-GCM. Preserve the encryption key or reconnect affected accounts after rotation. OAuth discovery must enforce issuer, audience, redirect and scope checks. Client metadata fetching must reject private destinations and redirects and enforce size and time limits. Treat YouTube metadata and comments as untrusted input.

Google API quotas and service limits still apply. Watch History, Watch Later, and the YouTube Music library are outside the supported API surface. Creator analytics require the appropriate user OAuth scopes.

## Development and checks

- Install with `pnpm install --frozen-lockfile`.
- Run `pnpm typecheck`, `pnpm test`, and `pnpm build`. The Firestore emulator requires Java 25.
- After building, run `pnpm test:e2e` for public navigation, setup states, endpoint copying, responsive layouts, and secret-free responses.
- Run `node scripts/scan-secrets.mjs` and `pnpm audit --audit-level=high`. CI runs the core checks on pushes and pull requests.
- Add tools under `src/server/tools/` with constrained input schemas, explicit scopes, clear descriptions, and accurate read-only/destructive annotations. Update tool tests and review snapshot changes.
- Test ownership isolation, missing scopes, interrupted writes, and cleanup. Use fixtures and disposable playlists for destructive tests.

## Self-hosting

Run this Next.js application on Vercel or another Node.js host with a dedicated Cloud Firestore Standard database. Your deployment uses your own Google project and OAuth credentials. Firebase Authentication and Firebase App Hosting are not required.

### Server environment

| Variable                                | Purpose                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| APP_URL                                 | Stable HTTPS origin, without a path or trailing slash                                               |
| FIREBASE_PROJECT_ID                     | Dedicated Firebase / Google Cloud project ID                                                        |
| FIREBASE_SERVICE_ACCOUNT_JSON           | Secret JSON credential for a dedicated runtime identity with `roles/datastore.user` on that project |
| BETTER_AUTH_SECRET                      | Independent random auth/encryption secret, at least 32 characters                                   |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Web OAuth client in your dedicated Google project                                                   |
| GOOGLE_API_KEY                          | Optional restricted API key for public search only                                                  |
| TOKEN_ENCRYPTION_KEY                    | Exactly 32 random bytes, base64 encoded                                                             |
| CRON_SECRET                             | Independent random maintenance bearer secret                                                        |
| OWNER_EMAIL                             | Verified Google sign-in email for the sole owner                                                    |
| OPERATOR_EMAIL                          | Published privacy contact; required to enable account access                                        |
| DEPLOYMENT_MODE                         | `self-hosted` for operator BYOK or `managed`                                                        |

Set the variables in Vercel’s server environment. Set OWNER_EMAIL explicitly. If omitted, OPERATOR_EMAIL also identifies the owner. For `FIREBASE_SERVICE_ACCOUNT_JSON`, paste the complete JSON object as one secret value; do not upload a credential file to GitHub. Local `.env.local` can contain a single-quoted JSON value on one line. Never prefix secrets with `NEXT_PUBLIC_`. Rotate a compromised key immediately and revoke the old key in IAM after replacing it.

On Google-hosted infrastructure, application default credentials can be used instead with an attached least-privilege identity and `FIREBASE_USE_ADC=true`. For local ADC, `GOOGLE_APPLICATION_CREDENTIALS` points to a protected file outside the repository. Never set `FIRESTORE_EMULATOR_HOST` in production.

### Firebase setup

1. Create a separate Firebase project. Stay on Spark with billing disabled for the free pilot. Create the `(default)` Cloud Firestore database in **Standard** edition and choose a nearby region. The checked-in default region is `us-east4`; change `firebase.json` before provisioning a different region.
2. Sign in with `pnpm exec firebase login`. From this repository, deploy server-only rules and index exclusions with `pnpm exec firebase deploy --only firestore --project YOUR_PROJECT_ID`.
3. Create a dedicated service account. Grant **Cloud Datastore User** (`roles/datastore.user`) only on this project. Create its JSON key and store it directly in Vercel's secret environment. Do not grant Owner, Editor, or IAM administration to the runtime identity.
4. Set `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON`. There are no SQL migrations. Better Auth and the application create their records as needed.
5. Use the emulator for tests, not your production database. Install Java 25 and run `pnpm test`. Tests require `FIRESTORE_EMULATOR_HOST` and use demo project IDs.

The deny-all Firestore rules block direct browser/mobile access, even for authenticated users. Admin SDK bypasses rules; application ownership checks remain mandatory. Index exclusions keep encrypted tokens and large job/preview payloads out of indexes. Avoid removing the indexed owner, job, connection, and cleanup timestamp fields. Operator CLI credentials are separate from the restricted runtime identity.

Spark has daily read/write/delete limits and storage limits. Jobs pause on errors and retain checkpoints; clients must resume deliberately. Authentication and cleanup also depend on Firestore availability. No automatic upgrades, paid TTL, Cloud Functions, or paid backups are configured. Monitor quota and the `app_maintenance/daily` timestamp. Free tiers do not promise continuous service or managed recovery.

### Google and Vercel setup

1. Import the public repository as a Next.js project on an eligible Vercel Hobby account. The Deploy button clones and deploys the app; it cannot provision Google consent or authorize accounts. Set `ENABLE_EXPERIMENTAL_COREPACK=1` in the project's environment variables so the build uses the pnpm version pinned in `package.json`.
2. Enable YouTube Data API v3 and optionally YouTube Analytics API in your project. Configure the consent screen, required scopes, and the owner as a test user. Create a **Web application** OAuth client.
3. Register exact callbacks: `https://YOUR-ORIGIN/api/auth/callback/google` and `https://YOUR-ORIGIN/api/google/callback`.
4. Set the server variables above, using separate random auth, token encryption, and cron secrets. Set `DEPLOYMENT_MODE=self-hosted`, the owner email, and your public privacy contact. Keep production credentials out of untrusted preview deployments.
5. Deploy and verify OAuth discovery and `/mcp`. Remote assistant clients need public HTTPS access to these routes; Vercel deployment protection must be configured by the project owner, while application OAuth protects account data.
6. Verify daily `/api/maintenance` execution. Vercel cron sends `CRON_SECRET` automatically. For an upgrade from the older approval workflow, call this production endpoint after rollout until it returns `legacyActivityPurged: true`. The purge removes old activity and backups and preserves connection credentials. Authenticate with the configured cron bearer secret.

Google Testing can require reconnection after seven days. Verification and directory submission have separate requirements. An API key alone cannot access private data, make writes, or request creator analytics. Changing Google credentials requires reconnection.

### Other hosts

Use `pnpm build` then `pnpm start`, a stable HTTPS reverse proxy, and a daily scheduler calling `/api/maintenance` with `Authorization: Bearer CRON_SECRET`. Configure your origin, Google callbacks and OAuth metadata consistently. Keep credentials in a secret manager and use separate development/production projects.

Complete the acceptance checks below before calling an instance ready. Review Google policies and Vercel Hobby eligibility for your use case. This repository never authorizes a paid upgrade.

## Playlist and music tools

Every tool name starts with `youtube_`. Channel tools take `connectionId` from `youtube_get_connection_status`. Changes also take `requestId`, a UUID. Resume unfinished work by job ID or reuse the same request ID and inputs. If a completion response was lost, check YouTube before submitting another write.

### Inspect

| Tool                | Inputs                                      | Returns                                                                                                                                        |
| ------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `analyze_playlists` | `playlistIds` (1–5), `match: video \| song` | Duplicates, unavailable items and, for two or more, common items, items in only one, and which videos are out of order compared with the first |
| `export_playlist`   | `playlistId`, `format: json \| csv`         | Up to 200 rows a call; follow `nextOffset`                                                                                                     |

### Change

Writes start immediately and return the result or an unfinished job ID.

| Tool                      | Inputs                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `edit_playlist`           | `playlistId` and either `operations` or `order`; `newTitle` writes the result to a new private playlist and leaves the original |
| `transfer_playlist_items` | `sourcePlaylistIds`, `targetPlaylistId` or `newTitle`, `mode`, optional `itemIds` and `skipExisting`                            |
| `plan_playlist_changes`   | `action: sort \| deduplicate \| merge \| remove_unavailable`; `sortBy` for up to three fields; `match: song`                    |
| `set_video_rating`        | `videoId`, or `videoIds` to like or unlike many                                                                                 |

#### Editing

`operations` are applied in order to the playlist as it is now. Item IDs are playlist item IDs, not video IDs.

```json
[
  { "type": "move", "itemIds": ["item3", "item4"], "toIndex": 0 },
  { "type": "replace", "itemId": "item7", "videoId": "dQw4w9WgXcQ" },
  { "type": "insert", "videoIds": ["9bZkp7q19f0"], "afterItemId": "item2" },
  { "type": "remove", "itemIds": ["item9"] }
]
```

Positions start at 0. `replace` puts the new video where the old one was, and keeps the old one if the new one cannot be added. To import a list, use `insert` with its video IDs. `order` is a list of item IDs: they take the places those items hold now, in the order listed, so a full list sets the whole order.

#### Transfer modes

| Mode          | Effect on the target                                                                | Effect on the sources                       |
| ------------- | ----------------------------------------------------------------------------------- | ------------------------------------------- |
| `copy`        | Appends the videos, skipping ones already there unless `skipExisting: false`        | None                                        |
| `move`        | As `copy`                                                                           | Removes each video once it is in the target |
| `add_missing` | Appends only absent videos                                                          | None                                        |
| `mirror`      | Adds, removes and reorders until it matches the sources                             | None                                        |
| `match_order` | Puts the videos it shares with the sources in their order; adds and removes nothing | None                                        |

Unavailable videos are left out and reported.

### Music

| Tool                  | Inputs                                                                                             | Returns                                                                                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_music_metadata`  | `playlistId` with `offset` and `limit`; or `videoIds` (up to 50); or `liked: true` and `pageToken` | Artist, song title, format, official status and version for each video; album, label and release date where YouTube credits them. A playlist scan also counts each kind |
| `find_music_versions` | `videoIds` (up to 5), or `playlistId` with optional `itemIds`; `prefer`                            | Candidates with a confidence level and reasons                                                                                                                          |

**Formats** are `official_audio`, `official_video` (a music video), `lyric_video`, `visualizer`, `performance_video` and `unknown`. **Variants** name a different recording: live, remix, cover, acoustic, instrumental, karaoke, sped up, slowed. **Official** is `yes` for auto-generated Topic and VEVO channels, `likely` for the artist's own channel, and otherwise `unknown`.

**Confidence** is `high` when an official upload in the wanted format has the same title, artist and variants and is within 10 seconds in length; `medium` when the names match but something else differs, such as a music video's longer intro; and `low` otherwise.

#### Converting a playlist between audio and video

1. `find_music_versions` with `playlistId` and `prefer: official_audio` or `official_video`. Every item is read. Items already in that format are skipped, and the rest are searched until the request deadline or Google’s quota is reached.
2. It returns `operations`, the high-confidence replacements, and `proposals`, which also lists the ones for you to decide.
3. Pass the operations you want to `edit_playlist`, with `newTitle` to keep the original. The tool starts applying the chosen replacements.
4. Use `itemIds` to continue with items that still need a search.

### Jobs

- A job sends up to 20 writes per request. `resume_job` continues it, and `skipFailed: true` passes over writes YouTube rejects, such as a removed video.
- Unfinished jobs can resume for up to 48 hours. The MCP deletes checkpoints on completion, with scheduled cleanup for expired checkpoints.
- `get_operation` lists planned steps and `get_job` returns current progress for unfinished work.
- Completion returns YouTube verification as `verified`, `unconfirmed` or `unchecked`.
- When a write response is lost, `resume_job` checks YouTube before proceeding. If it cannot confirm an insertion, it reports uncertainty and avoids another insertion.

### Limits

- Google API quotas apply. Split large changes into batches of up to 2,000 mutations per job.
- Converting in place takes two writes per song; into a new playlist, one.
- YouTube sets positions only on manually sorted playlists (`manual_sort_required`).
- No YouTube Music library, Liked Music, Watch Later or History. "Liked songs" are liked videos in the Music category.
- There is no ISRC or official-artist field, so versions and matches are estimates read from titles, channel names and credits.

### Superseded tools

`remove_playlist_items` and `get_permissions` are no longer listed, and still answer calls by name. Use `edit_playlist` with a `remove` operation, and `get_connection_status`, which now returns scopes.

## Acceptance checks

Before declaring a hosted deployment ready, use controlled test playlists and record outcomes without credentials or private content.

1. Verify owner sign-in, rejection of other accounts, read-only Google connection, and the selected channel.
2. Connect each supported assistant independently. Verify OAuth discovery, PKCE, issuer, audience, redirects, refresh, and scope enforcement.
3. Check reads, pagination, unavailable videos, disabled comments, and analytics scope errors.
4. Make an explicitly requested private write. Verify immediate execution without separate dashboard approval.
5. Exercise sort, deduplication, and source-preserving merge. Test interruption, quota errors, resume, cancellation, and uncertain writes without duplicate insertion.
6. Inspect Firestore for completed operations or leftover steps. Check expiry cleanup and permission removal during unfinished work.
7. Verify connector revocation, Google disconnection, and recovery from transient Google outages.
8. Scan source and browser bundles for secrets. Review dependencies before release.

Live OAuth and connector checks require authorized accounts. Mock tests alone cannot establish that they passed. Directory publication and paid upgrades require separate authorization.
