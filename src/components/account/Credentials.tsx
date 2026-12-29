import Link from "next/link";
import { Logo } from "@/components/Logo";
import type { connections } from "@/server/dashboard";

const permissions = [
  ["read", "See playlists, likes and subscriptions"],
  ["write", "Change playlists, ratings and comments"],
  ["analytics", "Read your channel’s statistics"],
] as const;

export function Credentials({
  accounts,
}: {
  accounts: Awaited<ReturnType<typeof connections>>;
}) {
  const selfHosted = process.env.DEPLOYMENT_MODE === "self-hosted";
  return (
    <section id="credentials" aria-labelledby="credentials-heading">
      <div className="panel">
        <div className="panel-heading">
          <h2 id="credentials-heading">Channels</h2>
          {accounts.length > 0 && (
            <form method="post" action="/api/google/connect">
              <button className="button secondary small">
                <Logo name="google" size={14} />
                Add account
              </button>
            </form>
          )}
        </div>
        {!accounts.length ? (
          <div className="panel-empty">
            <p>
              No accounts connected. Start with read access; Google shows
              exactly what you’re granting.
            </p>
            <form method="post" action="/api/google/connect">
              <button className="button primary">
                <Logo name="google" size={16} />
                Connect with Google
              </button>
            </form>
          </div>
        ) : (
          <ul className="rows">
            {accounts.map((c) => (
              <li className="channel" key={c.id}>
                <div className="channel-name">
                  <span className="channel-mark" aria-hidden="true">
                    {c.title.charAt(0).toUpperCase()}
                  </span>
                  <strong>{c.title}</strong>
                  <span className="tag good">{c.status}</span>
                </div>
                <form
                  method="post"
                  action="/api/connections"
                  className="channel-permissions"
                >
                  <input type="hidden" name="connectionId" value={c.id} />
                  <input type="hidden" name="action" value="permissions" />
                  <fieldset>
                    <legend>What assistants may do</legend>
                    {permissions.map(([p, about]) => (
                      <label className="permission" key={p}>
                        <input
                          type="checkbox"
                          name="permissions"
                          value={p}
                          defaultChecked={c.permissions.includes(p)}
                        />
                        <b>{p}</b>
                        <span>{about}</span>
                      </label>
                    ))}
                  </fieldset>
                  <button className="button secondary small">
                    Save permissions
                  </button>
                </form>
                <details className="channel-ids">
                  <summary>Show IDs</summary>
                  <code>Channel {c.channel_id}</code>
                  <code>Connection {c.id}</code>
                </details>
                <form
                  method="post"
                  action="/api/connections"
                  className="channel-remove"
                >
                  <input type="hidden" name="connectionId" value={c.id} />
                  <input type="hidden" name="action" value="disconnect" />
                  <button className="button danger small">
                    Disconnect & delete saved data
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <div className="panel-footer">
          <span>Ask Google for more access:</span>
          {["write", "analytics"].map((mode) => (
            <form method="post" action="/api/google/connect" key={mode}>
              <input type="hidden" name="mode" value={mode} />
              <button className="button secondary small">Enable {mode}</button>
            </form>
          ))}
        </div>
      </div>
      <p className="footnote">
        {selfHosted
          ? "This instance uses the operator’s Google project, set in server environment variables."
          : "Managed credentials: one Google project with per-user limits."}{" "}
        To use your own credentials,{" "}
        <Link href="/docs#self-host">deploy your own instance</Link>.
      </p>
      <details className="panel disclosure">
        <summary>Revoke access or delete account</summary>
        <div className="disclosure-body">
          <form method="post" action="/api/connections" className="danger-row">
            <input type="hidden" name="action" value="revoke_connectors" />
            <p>
              Sign every assistant out. Your Google connection stays, so you can
              reconnect.
            </p>
            <button className="button secondary small">
              Revoke all assistant connections
            </button>
          </form>
          <form method="post" action="/api/connections" className="danger-row">
            <input type="hidden" name="action" value="delete_account" />
            <p>
              Disconnect all Google accounts and delete your profile, connector
              grants, previews, jobs and usage records. Completed YouTube
              changes remain. Type DELETE to confirm.
            </p>
            <input
              className="field"
              name="confirmation"
              required
              pattern="DELETE"
              aria-label="Type DELETE to confirm account deletion"
            />
            <button className="button danger small">
              Permanently delete my account
            </button>
          </form>
        </div>
      </details>
    </section>
  );
}
