import { PageHeading } from "@/components/Shell";
export default function Privacy() {
  return (
    <div className="narrow wide">
      <PageHeading
        title="Privacy"
        description="How this instance handles account and YouTube data."
      />
      <article className="prose">
        <section>
          <h2>What we access</h2>
          <p>
            YouTube MCP uses YouTube API Services. Google sign-in provides your
            account ID, verified email, name, and profile information. When you
            connect YouTube, the service receives OAuth tokens and the API data
            needed for tools you request, within your granted permissions.
          </p>
          <p>
            The service stores encrypted Google tokens, channel identifiers, app
            grants, preferences, usage counts, operation previews, saved job
            progress, playlist backups, and song version search results. It does
            not request your Google password, download media, or use a built-in
            LLM.
          </p>
          <h2>How information is used and shared</h2>
          <p>
            We use information to authenticate you, call official APIs on your
            behalf, enforce limits, and execute approved changes. Requested tool
            results are shared with your connected assistant and become subject
            to that assistant provider’s privacy practices. Private data is not
            sent to an assistant unless requested through its authorized tools.
          </p>
          <p>
            Vercel hosts this application. Cloud Firestore stores account and
            operation data in a separate Firebase project. Independent
            self-hosted operators may select another database provider. Session
            cookies are necessary for sign-in, consent, and account management.
            Theme preference is stored on your device.
          </p>
          <h2>Retention and your controls</h2>
          <p>
            Short-lived OAuth state expires after ten minutes. Operation
            approvals expire after 24 hours. Operation data and direct-write
            records are deleted on the cleanup cycle within eight days of
            creation, except that a started job is kept with its preview for up
            to 30 days so it can finish. Playlist backups, holding a playlist’s
            title, description, video IDs and video titles, are made when you
            ask for one or before a job removes or moves videos, and are deleted
            after 30 days. Results of song version searches (video IDs, titles,
            channel names and match scores) are kept for 30 days so the same
            song is not searched twice. Usage and security records are retained
            up to 30 days plus the daily cleanup interval. No other durable copy
            of API read results is kept.
          </p>
          <p>
            Disconnect in the Channels section of your account to revoke access
            and delete connection data, previews, jobs, backups, and saved
            search results. Local access stops immediately. If Google’s
            revocation endpoint is temporarily unavailable, a durable encrypted
            task retries revocation. Data associated with a revoked connection
            is deleted promptly and within applicable YouTube deadlines.
          </p>
          <p>
            You can also revoke access in{" "}
            <a href="https://myaccount.google.com/permissions">
              Google’s security settings
            </a>
            . The service periodically validates saved connections and deletes
            data for revoked authorizations. The app does not control copies
            already delivered to an assistant; manage those through that
            provider.
          </p>
          <h2>Security and contact</h2>
          <p>
            Credentials remain server-side, Google tokens are encrypted at rest,
            and account ownership is checked before private data access. No
            service can guarantee absolute security. Do not paste secrets into
            conversations or public issues.
          </p>
          <p>
            Privacy contact:{" "}
            {process.env.OPERATOR_EMAIL ? (
              <a href={`mailto:${process.env.OPERATOR_EMAIL}`}>
                {process.env.OPERATOR_EMAIL}
              </a>
            ) : (
              "not configured. Account access stays disabled until the operator supplies a contact."
            )}
            .
          </p>
          <p>
            Read the{" "}
            <a href="https://policies.google.com/privacy">
              Google Privacy Policy
            </a>{" "}
            and{" "}
            <a href="https://www.youtube.com/t/terms">
              YouTube Terms of Service
            </a>
            . Self-hosted operators are responsible for updating this policy to
            accurately describe their deployment and providers.
          </p>
        </section>
      </article>
    </div>
  );
}
