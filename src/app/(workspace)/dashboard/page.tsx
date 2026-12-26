import Link from "next/link";
import { PageHeading, EmptyState } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { SetupNotice } from "@/components/SetupNotice";
import { dashboard } from "@/server/dashboard";
import { usage } from "@/server/quota";
export const dynamic = "force-dynamic";
export default async function Dashboard() {
  const data = await dashboard(),
    counts = data ? await usage(data.identity.userId) : [];
  const used = counts.reduce((n, x) => n + Number(x.used), 0);
  return (
    <>
      <PageHeading
        eyebrow="YOUR WORKSPACE"
        title="A little more in sync."
        description="Your accounts, assistants, and next steps. All in one place."
        action={
          <Link href="/connect" className="button primary">
            <Icon name="plus" size={18} />
            Connect an assistant
          </Link>
        }
      />
      {!data && <SetupNotice />}
      <div className="metrics-grid">
        {[
          [
            "Connected accounts",
            String(data?.connections.length || 0),
            "Google accounts you control",
            "link",
          ],
          [
            "Pending approvals",
            String(
              data?.operations.filter((x) => x.status === "pending").length ||
                0,
            ),
            "Waiting for your review",
            "shield",
          ],
          [
            "API activity today",
            String(used),
            "Estimated usage across quota buckets",
            "chart",
          ],
        ].map(([title, value, description, icon]) => (
          <div className="metric" key={title}>
            <div>
              <span>{title}</span>
              <Icon name={icon} size={19} />
            </div>
            <strong>{value}</strong>
            <small>{description}</small>
          </div>
        ))}
      </div>
      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-heading">
            <h2>YouTube accounts</h2>
            <span className="tag">GOOGLE OAUTH</span>
          </div>
          {!data?.connections.length ? (
            <EmptyState title="Your library starts here.">
              <p>
                Connect YouTube to let your assistant work with your playlists
                and account.
              </p>
              <form action="/api/google/connect" method="post">
                <button className="button secondary" disabled={!data}>
                  <Icon name="plus" size={17} />
                  Connect YouTube
                </button>
              </form>
              <small>
                Start with read access. Add permissions when you need them.
              </small>
            </EmptyState>
          ) : (
            <div className="account-list">
              {data.connections.map((c) => (
                <article key={c.id}>
                  <span className="account-icon">
                    <Icon name="play" />
                  </span>
                  <div>
                    <strong>{c.title}</strong>
                    <small>{c.channel_id}</small>
                    <code>{c.id}</code>
                  </div>
                  <span className="status-tag">{c.status}</span>
                </article>
              ))}
              <Link href="/credentials" className="text-link">
                Manage account permissions
                <Icon name="arrow" size={15} />
              </Link>
            </div>
          )}
        </section>
        <aside className="getting-started">
          <span className="eyebrow">THREE SMALL STEPS</span>
          <h2>Make the connection.</h2>
          <ol>
            {[
              ["Connect YouTube", "Sign in securely with Google."],
              ["Add your assistant", "Copy one endpoint into your MCP client."],
              ["Give it a first task", "Try “Show me my playlists.”"],
            ].map(([title, description], n) => (
              <li key={title}>
                <span>{n + 1}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link href="/connect" className="text-link">
            Open connection guide
            <Icon name="arrow" size={16} />
          </Link>
        </aside>
      </div>
      <section className="panel activity-panel">
        <div className="panel-heading">
          <h2>Approvals & playlist jobs</h2>
          <Icon name="clock" size={19} />
        </div>
        {!data?.operations.length && !data?.jobs.length ? (
          <div className="quiet-empty">
            <Icon name="check" />
            <p>
              All clear. Your assistant’s proposed changes will appear here.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Operation</th>
                  <th>Status</th>
                  <th>Next step</th>
                </tr>
              </thead>
              <tbody>
                {data.operations.map((op) => (
                  <tr key={op.id}>
                    <td>{op.kind.replaceAll("_", " ")}</td>
                    <td>
                      <span className="tag">{op.status}</span>
                    </td>
                    <td>
                      <Link href={`/approvals/${op.id}`}>
                        Review operation →
                      </Link>
                    </td>
                  </tr>
                ))}
                {data.jobs.map((j) => (
                  <tr key={j.id}>
                    <td>Playlist job · {j.cursor} steps completed</td>
                    <td>
                      <span className="tag">{j.status}</span>
                    </td>
                    <td>
                      <Link href={`/jobs/${j.id}`}>View progress →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="bottom-note">
        <Icon name="shield" size={17} />
        <span>
          Sensitive changes always come back to you. Review, approve, then let
          your assistant take it from there.
        </span>
        <Link href="/docs#permissions">How permissions work</Link>
      </div>
    </>
  );
}
