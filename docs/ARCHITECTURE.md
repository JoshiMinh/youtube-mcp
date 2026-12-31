# Approved design

## Current owner-only workflow

The hosted service uses Google sign-in and connector OAuth for a single owner. Authorized writes start through MCP and use temporary checkpoints while unfinished. Completion returns a result and removes the checkpoint. Maintenance deletes expired checkpoints and purges activity from the prior workflow. Google API quotas still apply. [Self-hosting and rollout](SELF-HOSTING.md) · [Current tool contracts](TOOLS.md)

## Historical pilot design

The design below describes the earlier multi-user approval pilot.

# Proposed architecture

Use one Next.js App Router application with TypeScript on Vercel’s Node.js runtime. Keep the UI, OAuth provider, MCP endpoint, and YouTube service layer in one repository. Use the official TypeScript MCP SDK, Better Auth with its OAuth Provider plugin, Zod for tool validation, Firebase Admin SDK and the Better Auth Firestore adapter, Google’s OAuth client library, and direct calls to official YouTube REST APIs. Use CSS with shared design tokens; avoid a large component framework.

Better Auth provides the app session and MCP authorization server. Its OAuth Provider supports PKCE, resource indicators, metadata discovery, rotating refresh tokens, CIMD, and dynamic client registration. Pin compatible stable versions and prove the complete flow in phase 1 before building tools. Do not write a custom OAuth protocol implementation. [Better Auth OAuth Provider](https://better-auth.com/docs/plugins/oauth-provider), [official MCP SDKs](https://modelcontextprotocol.io/docs/sdk).

Use a separate Firebase project with Cloud Firestore Standard on the no-billing Spark plan. Keep Next.js on Vercel. Firebase is the durable server database; Firebase Authentication is not used because the MCP authorization server remains Better Auth. No Redis, paid queue, built-in LLM, or permanent streaming connection is required. Free-tier exhaustion returns an unavailable response or pauses a job. No automatic billing upgrades.

The request path is: MCP client → HTTPS /mcp → app token validation → user permissions and quota reservation → approval check when required → Google API → structured result. The dashboard uses the same authorization and service layer. Firestore holds connections, approvals, quota reservations, and job checkpoints.

# Authentication and account isolation

1. An invited user signs in with Google identity scopes. Validate Google subject and verified email, then enforce the invitation before granting application access. Identify users by the stable Google subject rather than email alone.
2. The user separately connects YouTube. Request read access first; request write or analytics scopes only when enabling an implemented capability. Use OAuth authorization code flow, state, PKCE where supported, exact callback URLs, and server-side token exchange. Preserve refresh tokens when a refresh response omits a replacement.
3. The user copies the universal /mcp URL into their assistant’s custom connector UI. An unauthenticated protected request receives HTTP 401 with protected resource discovery metadata. Public discovery may expose static schemas and instructions, never account data.
4. The assistant uses the app’s authorization server. The user signs in and consents to app scopes such as youtube:read, youtube:write, analytics:read, and jobs:manage. Use PKCE S256, exact registered redirects, resource-bound access tokens, and rotating refresh tokens.
5. Each tool call validates issuer, audience, expiry, grant revocation, invitation status, tool scope, and Google permissions. Google access and refresh tokens never go to an MCP client. The server derives user identity from the token, never from a tool’s user_id argument.
6. A sensitive write creates an operation preview and dashboard review URL. The authenticated owner approves the exact parameters and source state. Consume that approval atomically when starting its job; changing parameters, account, or relevant playlist state invalidates it.
7. Disconnect immediately revokes Google access, revokes related connector grants, cancels pending work, and starts deletion. A user can revoke an individual connector independently.

Serve OAuth authorization-server and protected-resource metadata at their standards-compliant well-known paths. Support CIMD and rate-limited DCR compatibility, with pre-registration available for clients that need it. Validate metadata URLs against SSRF, private-network destinations, redirects, and oversized responses. Limit registration and OAuth traffic separately from YouTube quotas. [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization), [Claude authentication](https://claude.com/docs/connectors/building/authentication).

Use secure HttpOnly cookies, CSRF protection, output escaping, Content Security Policy, origin validation, request limits, and structured logs that omit secrets and raw private content. Treat video titles, descriptions, and comments as untrusted data. Use established library encryption for stored Google tokens; keep its encryption key and rotation versions in server-only Vercel variables. Never put secrets in NEXT_PUBLIC variables, URLs, Git history, screenshots, or browser bundles.

# Firestore schema (approved Firebase revision)

The operator approved a separate Firebase project after the initial SQL design. All collections are server-only. Client rules deny every read/write, including signed-in clients; Admin SDK access uses a dedicated roles/datastore.user identity. App queries and transactions enforce ownership because Admin SDK bypasses rules. No foreign keys or row-level SQL policies are assumed.

- Better Auth adapter collections: user, session, account, verification, OAuth clients/consents/access and refresh grants, signing keys, and rate limits. The adapter supplies authentication persistence and transactional uniqueness.
- app_connections: user_id, channel_id, granted scopes, encrypted tokens, expiry and validation timestamps, enabled permissions. app_connection_keys provides deterministic user/channel uniqueness.
- app_invitations: allowlisted email and invitation state; environment pilot emails can also authorize the pilot.
- app_google_states: single-use OAuth state, owner, verifier, expiry.
- app_quota: deterministic user/project/date/bucket IDs, count, creation timestamp. Both quota buckets and a usage event are written in one Firestore transaction.
- app_usage: minimal owner, method, estimated units, outcome and timestamp.
- app_operations: owner/connection, immutable parameters, source snapshots, steps, digest, approval state and expiry. Preview documents are capped below Firestore's 1 MiB limit.
- app_jobs: operation ID, owner, cursor, status, lease expiry/token, progress and bounded results. app_job_steps checkpoints each dispatched step and uncertain outcomes.
- app_direct_requests: owner, deterministic idempotency key, digest, dispatch state and result.
- app_request_limits: deterministic user/minute counts. app_revocations: encrypted token pending Google revocation. app_maintenance: last successful cleanup timestamp.

Use equality indexes on owner, connection and job IDs and timestamp indexes for cleanup. Large payloads and encrypted fields are excluded from indexing. Firestore transactions fence approvals, reservations, job leases and checkpoints; there are no process-local durability assumptions. Daily maintenance handles retention without billing-dependent TTL. Free Spark quota exhaustion may delay cleanup, so monitor failures and stop invitations if maintenance cannot run.

# MCP endpoint and tool directory

The universal URL is https://<deployment-domain>/mcp. The same path serves every user; identity comes from OAuth. Use the SDK’s supported Streamable HTTP handler and protocol negotiation, with no in-memory cross-request session requirement. Test current protocol clients and the older revisions actually used by target platforms.

Each tool has a title, precise input/output schemas, read-only/destructive annotations, permission requirements, bounded pagination, and actionable errors. Static discovery is account-independent. All YouTube execution requires an app user, including public search, to enforce managed quotas.

Read tools:

- youtube_search: videos, channels, or playlists, with official filters and pagination.
- youtube_get_videos and youtube_get_channels: batched metadata and public channel statistics.
- youtube_list_playlists and youtube_get_playlist_items: owned or accessible playlists and ordered items.
- youtube_list_subscriptions, youtube_list_liked_videos, and youtube_get_video_ratings.
- youtube_list_comment_threads and youtube_list_comment_replies.
- youtube_get_creator_analytics: validated, supported reports for an authorized channel; no arbitrary private analytics.
- youtube_get_connection_status, youtube_get_permissions, and youtube_get_usage.

Mutation tools:

- youtube_create_playlist and youtube_update_playlist: title, description, and visibility. Private creation requires explicit intent; public/unlisted creation and metadata publication require approval.
- youtube_delete_playlist, youtube_add_playlist_items, and youtube_remove_playlist_items.
- youtube_set_subscription: subscribe directly when requested; unsubscribe requires approval.
- youtube_set_video_rating: like directly when requested; removal and bulk changes require approval.
- youtube_create_comment, youtube_update_comment, and youtube_delete_comment: public text and destructive changes require approval. Ownership and YouTube permissions still apply.

Organization and execution tools:

- youtube_plan_playlist_changes: sort by supported metadata, merge, deduplicate by video or song, or remove unavailable items. Return a preview, estimated cost, operation ID, and approval URL.
- youtube_edit_playlist, youtube_transfer_playlist_items, and youtube_restore_playlist: explicit edits, copying and syncing between playlists, and rollback to a backup. All preview first. Analysis, export, backup, and music tools are listed in [TOOLS.md](TOOLS.md).
- youtube_get_operation: retrieve current preview/approval state.
- youtube_start_operation: start only an owned, unexpired, approved operation.
- youtube_get_job, youtube_resume_job, and youtube_cancel_job: inspect or control durable work. Cancellation stops future steps and preserves the report of completed changes.

A mutation tool returns approval_required for a gated request rather than executing it. The assistant cannot approve through MCP. Direct mutations still require explicit user intent and pass the same permission, quota, and idempotency checks. Adding several items counts as bulk; changing a public/unlisted playlist is treated as public even when the primitive action would otherwise be direct.

# Quotas and resumable work

Proposed configurable pilot defaults: 10 invited users, 5 search calls per user per Pacific day, and 1,000 general API units per user per day. Stop managed use at 90 search calls or 9,000 general units per project day, reserving headroom below Google’s documented defaults. The global limit takes precedence, so ten users are not guaranteed their full personal allowance simultaneously.

The current official quota table lists separate search and upload buckets, with 100 calls per day each, plus 10,000 units for other endpoints. Playlist item writes cost 50 units each. Each pagination request consumes quota. Keep costs and limits configurable and verify the project’s actual allocation before launch. Upload is outside this project’s requested tool set. [YouTube quota table](https://developers.google.com/youtube/data/determine_quota_cost).

Reserve quota transactionally before dispatch. Retain conservative charges for failures that may have reached Google, reconcile internal estimates, and honor quotaExceeded even if the local ledger shows room. The dashboard reports service estimates and links operators to Google’s authoritative project totals; it does not promise live billing-grade Google quota data.

Run bounded job chunks, targeting at most 20 mutations and less than 60 seconds per request, with lower limits when needed. Use database leases to prevent concurrent workers. Mark uncertain external writes for reconciliation instead of blindly retrying them: a network failure may occur after YouTube applied a change. Cancel, pause, retry-safe reads, and reconcile outcomes explicitly.

Save progress and support manual resume through the dashboard or MCP after limits reset. Recheck authorization, approvals, and playlist state before each resumed chunk. Never promise transactional rollback or exactly-once external API writes. Deletion, changing source playlists, unavailable videos, and concurrent edits produce clear partial-completion reports. Prefer merging into a new private playlist while preserving sources. A started job stays resumable for 30 days. Playlists that will lose or move items are backed up first, and backups are deleted after 30 days.

# UI and setup experience

Use a responsive YouTube-inspired interface with red accents, accessible contrast, keyboard navigation, light/dark modes, and original branding that does not imply Google endorsement.

- Landing page: capabilities, privacy explanation, pilot invitation notice, connect/setup links, GitHub and self-host links.
- Dashboard: active Google/channel connections, permission state, queued approvals, job progress, and quota remaining.
- Connector setup: copy the /mcp URL, OAuth guidance, separate current instructions for ChatGPT and Claude, troubleshooting, and a safe read-only smoke test.
- Credentials: hosted managed-mode status and limits; self-hosted environment configuration status, masked values, and reconnect workflow when OAuth credentials change.
- Usage: separate quota buckets, per-user counters, reset time, failures, and paused jobs.
- Tool directory: generated from the same registry as MCP tools, including scopes, confirmation behavior, quota notes, and examples.
- Documentation: public human instructions, /llms.txt, and a concise machine-readable setup document with exact routes and capability limits. Connection links land on setup; use platform deep links only when officially documented.

No official directory listing is needed for custom connections, but user plan, organization policy, and workspace permissions can affect availability. Prepare explicit tool/security metadata, stable HTTPS URLs, privacy/terms/support pages, icons, review-account instructions, and reproducible test cases. Directory publication remains a separate reviewed action with no acceptance guarantee. [ChatGPT custom connections](https://developers.openai.com/api/docs/guides/custom-mcp-server), [Claude connector guidance](https://claude.com/docs/connectors/building/index).

# API, policy, and hosting boundaries

Watch Later, Watch History, and a YouTube Music-specific library are not promised; the official Data API does not provide those general capabilities. Likes use supported ratings and liked-video access rather than editing system playlists as ordinary playlists. Comments depend on ownership, moderation permissions, and whether comments are enabled. Some private/deleted playlist entries cannot be fully resolved. [YouTube revision history](https://developers.google.com/youtube/data/revision_history).

Creator analytics require the relevant account’s OAuth permissions. Start with supported channel views, watch time, audience, and subscriber reports, validating allowed metric/dimension combinations. Revenue and content-owner reporting are outside the initial report templates. Service accounts are not a substitute for a user channel’s OAuth grant. [Analytics authorization](https://developers.google.com/youtube/reporting/guides/authorization).

Google OAuth testing is limited to configured test users; refresh tokens involving YouTube scopes can expire after seven days in Testing. The pilot needs a reconnect experience and a separate Google consent-screen test-user list. Production expansion may require scope/app verification, domain ownership, and a quota audit. [Google OAuth](https://developers.google.com/identity/protocols/oauth2), [app audience](https://support.google.com/cloud/answer/15549945).

Publish clear terms, a privacy policy, YouTube/Google links, data-sharing disclosures covering assistant clients, and account deletion/revocation controls. Minimize cached data; expire job snapshots after seven days and refresh/delete other API data within applicable policy limits. Run a daily authenticated cleanup task, deny access to expired data immediately, and alert the operator if cleanup falls behind. Revoke tokens immediately and remove associated authorized data promptly, within applicable deadlines. Avoid media downloads, scraping, and invented engagement scores. [YouTube policies](https://developers.google.com/youtube/terms/developer-policies).

Vercel Hobby functions currently have a 300-second maximum; bounded requests and manual resume avoid permanent SSE and background workers. Claude imposes additional response/time limits, so paginate and cap results below client limits. Free-tier infrastructure can suspend, and external verification timelines cannot be guaranteed. [Vercel function limits](https://vercel.com/docs/functions/limitations), [Claude server requirements](https://claude.com/docs/connectors/building/index).

# Proposed project structure

```text
youtube-mcp/
  src/app/
    (public)/             landing, tools, docs, privacy, terms
    (account)/            dashboard, connections, approvals, jobs, usage
    mcp/route.ts          universal Streamable HTTP endpoint
    api/auth/[...all]/    library-managed auth and OAuth routes
    api/google/           YouTube connect, callback, revoke
    api/jobs/             dashboard job controls
    api/maintenance/      authenticated cleanup
    .well-known/          discovery routes
    llms.txt/             agent setup index
  src/components/         shared responsive UI
  src/server/
    auth/                 identity, grants, scope enforcement
    mcp/                  registry, schemas, transport
    youtube/              API adapter and capability checks
    operations/           plans, approvals, execution
    jobs/                 leases, steps, reconciliation
    quota/                costs and atomic reservations
    db/                   repositories and SQL access
    security/             encryption, redaction, request checks
  db/migrations/
  docs/                   architecture, setup, self-host, policies
  tests/                  security, contracts, jobs, integration
  public/                 original branding assets
  .github/workflows/
  .env.example            variable names and dummy values only
  README.md
  CONTRIBUTING.md
  LICENSE                 proposed MIT license
  vercel.json
```

# Development phases and acceptance evidence

1. **Foundation and authentication proof.** Create the repository structure and migrations, deploy a minimal /mcp endpoint, connect Google, and complete app OAuth from MCP clients. Verify account isolation, audience/scopes, denied invitations, expired tokens, and connector revocation. Continue only after the deployed flow works in both target clients.
2. **Read tools and quota controls.** Add search, metadata, library reads, comments, usage, and supported analytics templates. Verify official response mappings, pagination, unavailable resources, per-user/global reservations, and missing Google scopes.
3. **Mutations and approvals.** Implement playlist, rating, subscription, and comment actions with dashboard previews. Verify direct single-action behavior, mandatory sensitive approvals, parameter tampering, expired/replayed approvals, and cross-user access denial.
4. **Playlist organization and durable jobs.** Add sort, merge, deduplication, leases, checkpoints, cancellation, pause/resume, and uncertain-write reconciliation. Verify concurrent edits, quota exhaustion, process interruption, and lost responses without duplicate insertions.
5. **Complete interface and independent deployment.** Finish all requested screens, themes, accessibility, tool directory, docs, agent setup instructions, environment validation, and Deploy to Vercel entry point. Verify a clean clone with a separate Google project and Cloud Firestore database. Google project setup, consent configuration, database provisioning, secrets, and exact redirect registration remain explicit setup steps; the deploy button cannot automate those permissions.
6. **Pilot release and publication readiness.** Run type checking, build, security/contract tests, dependency and secret scans, and end-to-end account flows. Verify maintenance/deletion and free-tier limits, add CI and release docs, publish the public GitHub repository, deploy the pilot, and prepare directory review materials. All requested supported core features are included by the completed pilot milestone; directory submissions and public registration are later launch actions.

Use test fixtures and controlled test playlists for automated checks. Avoid destructive tests against a user’s real library. Confirm actual ChatGPT/Claude access when user accounts are available; report any client checks blocked by account permissions.

# Review and execution inputs

The provider, dependencies, tool contracts, quota defaults, MIT license, report templates, and phase order above are proposals offered for approval. The previously agreed audience, BYOK boundary, approval policy, free-tier budget, and pause/resume behavior remain fixed unless the user changes them.

During setup, inspect authorized GitHub/Vercel connections and choose available project identifiers. Collect any missing Google project configuration, operator contact, and exact production callbacks then. Use the Vercel-provided domain initially to avoid a domain purchase. Never ask for secrets in chat; enter them through server environment management.

No project implementation has begun. Approval to implement this plan authorizes work within these boundaries; paid upgrades and directory publication are not included.

# Security boundaries

- The app issues connector OAuth tokens; Google tokens stay server-side.
- Each request requires a current invitation, valid app grant, and required scope.
- Connection/operation/job IDs never replace owner authorization.
- Sensitive actions require immutable dashboard approvals.
- Quotas use Firestore transactions, not process memory.
- CIMD fetching pins an approved public IPv4 address, refuses redirects, limits body size, and times out. IPv6-only metadata is intentionally rejected pending complete address classification.
- Google tokens use authenticated encryption; never rotate or discard the encryption key without migrating stored tokens or requiring reconnection.
- A lost external-write response is uncertain. Do not blindly retry.

Firestore client rules deny all direct access. The server uses a dedicated Cloud Datastore User identity and explicit ownership predicates; Admin SDK bypasses Security Rules. Firestore transactions enforce quota, approval, lease, and idempotency state. Test the rules and application authorization separately.

App access tokens expire after 15 minutes. Removing app consent through this dashboard invalidates them immediately because MCP requests check live consent; the authorization provider’s token-only revocation can leave an already-issued JWT valid until expiry. Disconnecting Google removes related consents and stops tool execution.

Before a public production launch, complete independent security review, Google verification, real multi-user/client acceptance checks, alerting for failed cleanup, and a dependency/secret audit. Secrets must never enter logs or source control.

Dependency audit at the Firebase migration found no high/critical advisories; seven moderate advisories remain in development-only Firebase CLI dependencies. Do not use the CLI as a production request handler. Recheck advisories before release.
