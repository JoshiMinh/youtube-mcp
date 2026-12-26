# Acceptance checks

## Automated

- `npm run typecheck` validates server, tools, routes, and UI.
- `npm test` checks authenticated token storage, metadata URL boundaries, Pacific quota resets, tool scope enforcement, owner isolation, Firestore client rule denials, quota rollback, and transactional quota reservation, single-use approvals, OAuth/PKCE token exchange and replay/revocation, actual MCP initialization, and job checkpoint behavior. Requires Java 25 for the official Firestore emulator.
- `npm run build` validates the production Next.js bundle.
- `npm run test:e2e` verifies public navigation, tool filtering, setup states, endpoint copy, themes, mobile layout, and secret-free setup responses.

## Live checks (required before calling the hosted pilot ready)

Use two invited Google test accounts and test playlists that contain no valuable data. Record outcomes without tokens or private content.

1. Sign in, reject an uninvited account, and connect Google with read-only access. Confirm the correct selected channel.
2. Register/connect ChatGPT and Claude independently using Streamable HTTP OAuth. Check metadata, PKCE, issuer, audience, callback validation, refresh, and user-level identity.
3. Use both users to request the other user’s connection, approval, and job IDs. All must fail without returning private content.
4. Confirm every read tool, pagination, unavailable videos, disabled comments, and valid analytics templates. Missing scopes must produce reconnect guidance.
5. Confirm an explicit single private-playlist addition, like, and subscription. Use unique idempotency keys and verify retry behavior.
6. Preview each sensitive mutation. Verify no YouTube write happens before dashboard approval. Alter parameters, expire approval, replay it, and change the source playlist; execution must fail safely.
7. Run sort, dedup, and a source-preserving merge. Exhaust a small test quota and manually resume after resetting only the test configuration. Interrupt a request and inspect the uncertain-write behavior.
8. Cancel a job and verify completed work remains accurately reported. Check permission removal during a job.
9. Revoke connector consent, disconnect Google, revoke from Google externally, and verify local denial, cleanup, and durable revocation retry. Test Google outage separately: a transient outage must not delete an otherwise valid account.
10. Confirm public pages and browser bundles contain no server secrets; run a secret scan before public GitHub publication.

No successful live Google/OAuth check should be claimed solely from mocks or a setup-only deployment. Directory submission is a separate action with its own review requirements.
