import Link from "next/link";
import type { RecordData } from "@/server/store";
import { estimate, type Step } from "@/server/operations";
import { PageHeading } from "./Shell";

const SHOWN = 500;

export function ApprovalView({ id, op }: { id: string; op: RecordData }) {
  const steps = op.steps as Step[],
    summary: string[] = op.summary || [];
  const { estimatedMutationUnits, estimatedDays } = estimate(steps.length);
  const open = op.status === "pending" || op.status === "approved";
  const backsUp = steps.some(
    (s) =>
      (s.path === "playlistItems" && s.method !== "POST") ||
      (s.path === "playlists" && s.method === "DELETE"),
  );
  const request = <pre>{JSON.stringify(op.parameters, null, 2)}</pre>;
  return (
    <>
      <PageHeading
        title="Review changes"
        description="Check the account and the changes before approving."
      />
      <div className="detail-grid">
        <section className="panel panel-body">
          {summary.length ? (
            <>
              <h2>What will change</h2>
              <ul className="change-list">
                {summary.slice(0, SHOWN).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              {summary.length > SHOWN && (
                <p className="muted">
                  {summary.length - SHOWN} more are listed under every API
                  change.
                </p>
              )}
              <details>
                <summary>View the request</summary>
                {request}
              </details>
            </>
          ) : (
            <>
              <h2>Exact request</h2>
              {request}
            </>
          )}
          <details>
            <summary>View every API change</summary>
            <pre>{JSON.stringify(steps, null, 2)}</pre>
          </details>
        </section>
        <aside className="panel panel-body detail-summary">
          <div className="panel-title">
            <h2>{op.kind.replaceAll("_", " ")}</h2>
            <span className="tag">{op.status}</span>
          </div>
          <dl className="facts">
            <div>
              <dt>Account connection</dt>
              <dd>
                <code>{op.connection_id}</code>
              </dd>
            </div>
            <div>
              <dt>Mutations</dt>
              <dd>{steps.length}</dd>
            </div>
            <div>
              <dt>Estimated write units</dt>
              <dd>{estimatedMutationUnits}</dd>
            </div>
            <div>
              <dt>Daily allowances</dt>
              <dd>{estimatedDays}</dd>
            </div>
            <div>
              <dt>{open ? "Approval expires" : "Kept until"}</dt>
              <dd>{new Date(op.expires_at).toUTCString()}</dd>
            </div>
          </dl>
          <p className="muted">
            Changes are applied step by step. Completed changes remain if you
            cancel or a limit is reached. A changed playlist needs a fresh
            preview.
          </p>
          {estimatedDays > 1 && (
            <p className="muted">
              This is more than one day of writes. Resume the job after each
              daily reset; it stays resumable for 30 days.
            </p>
          )}
          {backsUp && (
            <p className="muted">
              Playlists that lose or move videos are backed up for 30 days when
              the job starts.
            </p>
          )}
          {op.status === "pending" ? (
            <form method="post" action={`/api/operations/${id}`}>
              <input type="hidden" name="action" value="approve" />
              <button className="button primary">
                Approve these exact changes
              </button>
            </form>
          ) : op.status === "approved" ? (
            <form method="post" action={`/api/operations/${id}`}>
              <input type="hidden" name="action" value="start" />
              <button className="button primary">
                Start approved operation
              </button>
            </form>
          ) : (
            <Link href="/account#overview" className="button secondary">
              Back to account
            </Link>
          )}
        </aside>
      </div>
    </>
  );
}
