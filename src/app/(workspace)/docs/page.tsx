import Link from "next/link";
import { PageHeading } from "@/components/Shell";
import { appUrl } from "@/server/config";
export const dynamic = "force-dynamic";
export default function Docs() {
  return (
    <>
      <PageHeading
        eyebrow="A CLEAR WAY IN"
        title="A connection you can understand."
        description="Setup, permissions, and the boundaries of the official YouTube APIs."
      />
      <div className="docs-layout">
        <nav className="docs-toc" aria-label="Documentation sections">
          {[
            ["setup", "Get started"],
            ["connectors", "MCP clients"],
            ["permissions", "Permissions"],
            ["playlists", "Playlist jobs"],
            ["self-host", "Self-hosting"],
            ["limits", "API limits"],
            ["support", "Support"],
          ].map(([id, label]) => (
            <a href={`#${id}`} key={id}>
              {label}
            </a>
          ))}
        </nav>
        <div className="prose">
          <section id="setup">
            <h2>Get started</h2>
            <ol>
              <li>
                Sign in with an invited Google account. An operator must add you
                to the service invitation list and, during Google OAuth Testing,
                to Google’s test-user list.
              </li>
              <li>
                Open <Link href="/credentials">Accounts & credentials</Link> and
                connect YouTube. Start with read access; add write or analytics
                permissions when needed.
              </li>
              <li>
                Copy <code>{appUrl()}/mcp</code> from{" "}
                <Link href="/connect">Connect an assistant</Link>. Add it as a
                custom remote MCP connection and use OAuth.
              </li>
              <li>
                Ask the assistant to show your connected channels, then list
                your playlists.
              </li>
            </ol>
            <h3>Setting up this instance</h3>
            <p>
              The operator configures PostgreSQL, Google OAuth, encryption keys,
              a privacy contact, and the pilot email list as server-only
              environment variables. Run auth migrations before application
              migrations. The repository’s <code>.env.example</code> and README
              contain the exact commands. An unconfigured instance shows setup
              guidance and disables account access.
            </p>
          </section>
          <section id="connectors">
            <h2>One endpoint, individual accounts</h2>
            <p>
              The transport is Streamable HTTP at <code>/mcp</code>. Each user
              completes app OAuth; the endpoint URL contains no token or user
              identifier. Google tokens never go to the assistant.
            </p>
            <p>
              ChatGPT and Claude custom connections do not require an official
              directory listing. Availability depends on the product, account,
              workspace settings, and organization policies. Some clients
              require administrator approval.
            </p>
            <p>
              The server publishes OAuth discovery metadata, supports PKCE S256,
              CIMD, and dynamic client registration, and exposes a{" "}
              <a href="/llms.txt">setup index for agents</a>. Keep the issuer
              and production URL stable. Copy callback URLs from the client’s
              current setup UI instead of guessing them.
            </p>
            <h3>Common connection errors</h3>
            <ul>
              <li>
                <strong>setup_required:</strong> The operator must finish the
                database and Google configuration.
              </li>
              <li>
                <strong>unauthorized:</strong> Sign in again with the invited
                account, then reconnect the assistant.
              </li>
              <li>
                <strong>insufficient_scope:</strong> Reauthorize the connector
                with the required app permission.
              </li>
              <li>
                <strong>google_scope_required:</strong> Enable the relevant
                Google capability in Accounts & credentials.
              </li>
              <li>
                <strong>quota_exhausted:</strong> Resume after the Pacific daily
                reset or ask the operator to inspect Google’s project quota.
              </li>
            </ul>
          </section>
          <section id="permissions">
            <h2>Permission to act is yours</h2>
            <p>
              App scopes control which tools the connector can call. Google
              scopes control what YouTube allows. Local connection toggles can
              reduce access immediately; they cannot add a Google permission you
              have never granted.
            </p>
            <p>
              Individual requested additions to private playlists, likes, and
              subscriptions may run directly. Deletions, bulk operations, public
              comments, public playlist changes, and visibility changes require
              approval in the account dashboard.
            </p>
            <p>
              Review the exact proposed parameters and account. Approval expires
              and cannot be reused for different changes. The assistant cannot
              approve on your behalf through an MCP tool.
            </p>
            <p>
              Use Accounts & credentials to revoke all assistant grants or
              disconnect Google and delete stored connection data. Google’s{" "}
              <a href="https://myaccount.google.com/permissions">
                third-party access settings
              </a>{" "}
              also let you revoke access.
            </p>
          </section>
          <section id="playlists">
            <h2>Playlist jobs that remember their place</h2>
            <p>
              Sort by title, date added, or source channel name. Deduplicate by
              video ID. Merge into a new private playlist while preserving every
              source.
            </p>
            <p>
              The assistant first creates a preview. You review it in the
              dashboard, approve it, and start the job. Each request runs a
              bounded chunk. At a quota or execution limit, progress is saved.
              Resume explicitly through the dashboard or assistant.
            </p>
            <p>
              YouTube writes are not transactional. Cancellation stops future
              steps; completed changes remain and a request already in flight
              may finish. If a response is lost, the job stops as uncertain.
              Inspect the affected YouTube resource and create a fresh plan
              after reconciling the change.
            </p>
            <p>
              A changed playlist or expired approval requires a fresh preview.
              This pilot caps organization previews and jobs at 2,000 items or
              changes.
            </p>
          </section>
          <section id="self-host">
            <h2>Your instance, your Google project</h2>
            <p>
              Clone the public repository or use its Deploy to Vercel button. A
              deployment starts the app; it cannot create your Google consent
              screen or authorize your accounts for you.
            </p>
            <ol>
              <li>
                Create a dedicated Google Cloud project. Enable YouTube Data API
                v3 and YouTube Analytics API if needed.
              </li>
              <li>
                Configure the OAuth consent screen, required scopes, and test
                users. Create Web application OAuth credentials.
              </li>
              <li>
                Register <code>{appUrl()}/api/auth/callback/google</code> for
                identity and <code>{appUrl()}/api/google/callback</code> for
                YouTube. On your own instance, substitute your exact deployment
                origin.
              </li>
              <li>
                Provision PostgreSQL. Set{" "}
                <code>DEPLOYMENT_MODE=self-hosted</code>, <code>APP_URL</code>,{" "}
                <code>DATABASE_URL</code>, Google credentials, pilot emails,
                operator email, and generated secrets in Vercel environment
                variables.
              </li>
              <li>
                Pull server environment variables locally, run{" "}
                <code>npm run db:auth</code>, then{" "}
                <code>npm run db:migrate</code>. Deploy and verify the cleanup
                task and OAuth flows.
              </li>
            </ol>
            <p>
              An optional Google API key supports public search. Private data
              and writes require OAuth credentials from the same operator’s
              project. Credentials stay in server environment variables; there
              is no browser secret-entry form or credential pooling.
            </p>
            <p>
              Vercel Hobby and database free tiers have limits and eligibility
              rules. No paid upgrades are automatic.
            </p>
          </section>
          <section id="limits">
            <h2>What the API can and cannot do</h2>
            <ul>
              <li>
                Watch History, Watch Later, and a general YouTube Music library
                API are unsupported.
              </li>
              <li>
                Private creator analytics require channel authorization;
                arbitrary channels’ watch time and revenue are not available.
              </li>
              <li>
                Google may omit unavailable or private videos. Comments can be
                disabled; ownership and moderation permissions still apply.
              </li>
              <li>
                Google OAuth Testing refresh tokens involving YouTube scopes can
                expire after seven days. Reconnecting is expected during
                testing.
              </li>
              <li>
                Search and general API units have separate limits. The dashboard
                reports service estimates; Google Cloud Console is authoritative
                for project totals.
              </li>
              <li>
                No video/audio downloads, scraping, playback, LLM integration,
                or invented engagement scores are included.
              </li>
            </ul>
            <p>
              See{" "}
              <a href="https://developers.google.com/youtube/data/determine_quota_cost">
                Google’s quota reference
              </a>
              ,{" "}
              <a href="https://developers.google.com/youtube/terms/developer-policies">
                YouTube Developer Policies
              </a>
              , and{" "}
              <a href="https://developers.google.com/youtube/data/revision_history">
                API revision history
              </a>
              .
            </p>
          </section>
          <section id="support">
            <h2>Need a hand?</h2>
            <p>
              Report reproducible bugs in{" "}
              <a href="https://github.com/JoshiMinh/youtube-mcp/issues">
                GitHub Issues
              </a>
              . Never include credentials, raw tokens, private playlist data, or
              unredacted logs. For privacy questions, contact{" "}
              {process.env.OPERATOR_EMAIL ? (
                <a href={`mailto:${process.env.OPERATOR_EMAIL}`}>
                  {process.env.OPERATOR_EMAIL}
                </a>
              ) : (
                "the instance operator. A privacy contact must be configured before account access is enabled"
              )}
              .
            </p>
            <p>
              YouTube MCP is an independent open-source project. It is not
              affiliated with or endorsed by Google, YouTube, OpenAI, or
              Anthropic.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
