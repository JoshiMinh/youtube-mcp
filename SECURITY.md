# Security policy

Do not publish vulnerabilities, credentials, private API results, or unredacted logs in public issues. Contact the configured instance operator for data incidents. Repository vulnerability reports can use GitHub private vulnerability reporting when the owner has enabled it.

## Boundaries

- The app issues connector OAuth tokens; Google tokens stay server-side.
- Each request requires a current invitation, valid app grant, and required scope.
- Connection/operation/job IDs never replace owner authorization.
- Sensitive actions require immutable dashboard approvals.
- Quotas use atomic PostgreSQL updates, not process memory.
- CIMD fetching pins an approved public IPv4 address, refuses redirects, limits body size, and times out. IPv6-only metadata is intentionally rejected pending complete address classification.
- Google tokens use authenticated encryption; never rotate or discard the encryption key without migrating stored tokens or requiring reconnection.
- A lost external-write response is uncertain. Do not blindly retry.

The initial pilot uses a shared database owner with explicit ownership predicates. RLS defense requires a non-owner application role; see self-hosting instructions. Do not misrepresent row policies as a substitute for correct repository authorization.

App access tokens expire after 15 minutes. Removing app consent through this dashboard invalidates them immediately because MCP requests check live consent; the authorization provider’s token-only revocation can leave an already-issued JWT valid until expiry. Disconnecting Google removes related consents and stops tool execution.

Before a public production launch, complete independent security review, Google verification, real multi-user/client acceptance checks, alerting for failed cleanup, and a dependency/secret audit. Secrets must never enter logs or source control.
