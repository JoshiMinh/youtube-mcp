import Link from "next/link";
import { PageHeading, EmptyState } from "@/components/Shell";
import { SetupNotice } from "@/components/SetupNotice";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { connections, signedIn } from "@/server/dashboard";
export const dynamic = "force-dynamic";
export default async function Credentials() {
  const identity = await signedIn(),
    accounts = identity ? await connections(identity.userId) : [],
    selfHosted = process.env.DEPLOYMENT_MODE === "self-hosted";
  return (
    <>
      <PageHeading
        title="Accounts & credentials"
        description="Choose what your assistant can access. Keep Google credentials on the server."
      />
      {!identity && <SetupNotice />}
      <section className="mode-panel">
        <span className="feature-icon">
          <Icon name="key" />
        </span>
        <div>
          <h2>
            {selfHosted
              ? "Your credentials. Your instance."
              : "Managed API credentials"}
          </h2>
          <p>
            {selfHosted
              ? "This instance uses the operator’s Google project. Set API keys and OAuth credentials in server environment variables."
              : "The hosted pilot uses one managed Google project with per-user limits. You authorize access to your own YouTube account."}
          </p>
        </div>
        <span className="tag">
          {selfHosted ? "SELF-HOSTED BYOK" : "MANAGED MODE"}
        </span>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Google connections</h2>
          <form method="post" action="/api/google/connect">
            <button className="button secondary small" disabled={!identity}>
              <Logo name="google" size={16} />
              Add account
            </button>
          </form>
        </div>
        {!accounts.length ? (
          <EmptyState title="No accounts connected.">
            <p>
              Start with read-only access. Google will show you exactly what
              you’re granting.
            </p>
            <form method="post" action="/api/google/connect">
              <button className="button primary" disabled={!identity}>
                <Logo name="google" size={18} />
                Connect with Google
              </button>
            </form>
          </EmptyState>
        ) : (
          <div className="account-list">
            {accounts.map((c) => (
              <article className="credential-account" key={c.id}>
                <div>
                  <strong>{c.title}</strong>
                  <small>{c.channel_id}</small>
                  <code>{c.id}</code>
                </div>
                <span className="status-tag">{c.status}</span>
                <form method="post" action="/api/connections">
                  <input type="hidden" name="connectionId" value={c.id} />
                  <input type="hidden" name="action" value="permissions" />
                  <fieldset>
                    <legend>Enabled tool permissions</legend>
                    {["read", "write", "analytics"].map((p) => (
                      <label className="checkbox" key={p}>
                        <input
                          type="checkbox"
                          name="permissions"
                          value={p}
                          defaultChecked={c.permissions.includes(p)}
                        />
                        {p}
                      </label>
                    ))}
                  </fieldset>
                  <button className="button secondary small">
                    Save permissions
                  </button>
                </form>
                <form method="post" action="/api/connections">
                  <input type="hidden" name="connectionId" value={c.id} />
                  <input type="hidden" name="action" value="disconnect" />
                  <button className="button danger small">
                    Disconnect & delete saved data
                  </button>
                </form>
              </article>
            ))}
          </div>
        )}
      </section>
      <div className="two-columns">
        <section className="panel padded">
          <h2>Add Google permissions</h2>
          <p className="muted">
            New capabilities may need an additional Google consent screen.
            Changing a local permission alone cannot grant a new Google scope.
          </p>
          <div className="button-row">
            {["write", "analytics"].map((mode) => (
              <form method="post" action="/api/google/connect" key={mode}>
                <input type="hidden" name="mode" value={mode} />
                <button className="button secondary" disabled={!identity}>
                  Enable {mode}
                </button>
              </form>
            ))}
          </div>
        </section>
        <section className="panel padded">
          <h2>Bring your own credentials</h2>
          <p className="muted">
            BYOK is available on independent self-hosted instances. An API key
            supports public data; private reads and writes also need OAuth
            credentials.
          </p>
          <Link href="/docs#self-host" className="text-link">
            Deploy your own instance
            <Icon name="arrow" size={16} />
          </Link>
        </section>
      </div>
      <section className="panel padded">
        <h2>Connected assistant permissions</h2>
        <p className="muted">
          Revoking all assistant connections invalidates access and refresh
          grants. Your Google connection remains available to reconnect an
          assistant.
        </p>
        <form method="post" action="/api/connections">
          <input type="hidden" name="action" value="revoke_connectors" />
          <button className="button secondary" disabled={!identity}>
            Revoke all assistant connections
          </button>
        </form>
      </section>
      <section className="panel padded">
        <h2>Delete your account</h2>
        <p className="muted">
          Disconnect all Google accounts and delete your profile, connector
          grants, previews, jobs, and usage records. Completed YouTube changes
          remain. Type DELETE to confirm.
        </p>
        <form method="post" action="/api/connections">
          <input type="hidden" name="action" value="delete_account" />
          <label className="checkbox">
            Confirmation{" "}
            <input
              name="confirmation"
              required
              pattern="DELETE"
              aria-label="Type DELETE to confirm account deletion"
              disabled={!identity}
            />
          </label>
          <button className="button danger" disabled={!identity}>
            Permanently delete my account
          </button>
        </form>
      </section>
    </>
  );
}
