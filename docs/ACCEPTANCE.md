# Acceptance checks

## Automated

- `pnpm typecheck` validates server, tools, routes, and UI.
- `pnpm test` checks token storage, scope enforcement, owner isolation, OAuth, Firestore client rules, resumable writes, and activity cleanup. Requires Java 25 for the official Firestore emulator.
- `pnpm build` validates the production Next.js bundle.
- `pnpm test:e2e` verifies public navigation, tool filtering, setup states, endpoint copy, the dark theme, mobile layout, and secret-free setup responses.

## Live checks (required before calling the hosted pilot ready)

Use one configured owner and a second Google test account and test playlists that contain no valuable data. Record outcomes without tokens or private content.

1. Sign in, reject the second account, and connect Google with read-only access. Confirm the correct selected channel.
2. Register/connect ChatGPT and Claude independently using Streamable HTTP OAuth. Check metadata, PKCE, issuer, audience, callback validation, refresh, and user-level identity.
3. Verify the second account and its old connector grants cannot use the hosted MCP.
4. Confirm every read tool, pagination, unavailable videos, disabled comments, and valid analytics templates. Missing scopes must produce reconnect guidance.
5. Confirm an explicit single private-playlist addition, like, and subscription. Use unique idempotency keys and verify retry behavior.
6. Run a requested write through MCP and verify it completes without a dashboard approval. Check that Firestore retains no completed operation or step records.
7. Run sort, dedup, and a source-preserving merge. Simulate a Google quota failure and resume the job. Interrupt a write after YouTube receives it and verify resuming does not duplicate it.
8. Cancel a job and verify completed work remains accurately reported. Check permission removal during a job.
9. Revoke connector consent, disconnect Google, revoke from Google externally, and verify local denial, cleanup, and durable revocation retry. Test Google outage separately: a transient outage must not delete an otherwise valid account.
10. Confirm public pages and browser bundles contain no server secrets; run a secret scan before public GitHub publication.

No successful live Google/OAuth check should be claimed solely from mocks or a setup-only deployment. Directory submission is a separate action with its own review requirements.
