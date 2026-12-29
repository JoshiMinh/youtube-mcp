import Link from "next/link";
import type { job } from "@/server/jobs";
import { PageHeading } from "./Shell";

// Errors that will happen again if the same step is retried.
const skippable = [
  "youtube_error",
  "video_not_found",
  "duplicate_video",
  "playlist_full",
];

export function JobView({
  id,
  job: j,
}: {
  id: string;
  job: Awaited<ReturnType<typeof job>>;
}) {
  return (
    <div className="narrow wide">
      <PageHeading title="Playlist job" />
      <section className="panel panel-body">
        <div className="panel-title">
          <h2>
            {j.total === undefined
              ? `${j.cursor} API ${j.cursor === 1 ? "step" : "steps"} completed`
              : `${j.cursor} of ${j.total} API steps done`}
          </h2>
          <span className="tag">{j.status.replaceAll("_", " ")}</span>
        </div>
        {j.total !== undefined && (
          <progress
            className="job-progress"
            value={j.cursor}
            max={j.total}
            aria-label="Job progress"
          />
        )}
        {j.skipped > 0 && <p className="muted">Steps skipped: {j.skipped}.</p>}
        {j.status === "paused" && j.remaining > 0 && (
          <p className="muted">
            {j.remaining} {j.remaining === 1 ? "step" : "steps"} left, about{" "}
            {j.estimatedDaysRemaining} daily{" "}
            {j.estimatedDaysRemaining === 1 ? "allowance" : "allowances"}.
          </p>
        )}
        {j.error && (
          <p className="error-text">
            Last status: {j.error}.{" "}
            {j.status === "uncertain"
              ? "A write may have completed before its response was lost. Check and resume reads YouTube first, and repeats a write only when that is safe. If it stays uncertain, try again in ten minutes, then inspect the playlist and create a fresh plan."
              : "Check your permissions and allowance before resuming."}
          </p>
        )}
        {j.verification && (
          <>
            <p className="muted">
              {j.verification.status === "verified"
                ? "Checked against YouTube: the changes are there."
                : j.verification.status === "unconfirmed"
                  ? "YouTube does not show everything yet. It can lag behind, so check again later."
                  : "These changes were not checked against YouTube."}
            </p>
            {j.verification.differences.length > 0 && (
              <ul className="change-list">
                {j.verification.differences.map((line: string) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="button-row">
          {(j.status === "paused" || j.status === "uncertain") && (
            <form method="post" action={`/api/jobs/${id}`}>
              <input type="hidden" name="action" value="resume" />
              <button className="button primary">
                {j.status === "paused"
                  ? "Resume next chunk"
                  : "Check and resume"}
              </button>
            </form>
          )}
          {j.status === "paused" && skippable.includes(j.error) && (
            <form method="post" action={`/api/jobs/${id}`}>
              <input type="hidden" name="action" value="skip" />
              <button className="button secondary">
                Skip rejected steps and resume
              </button>
            </form>
          )}
          {!["completed", "cancelled"].includes(j.status) && (
            <form method="post" action={`/api/jobs/${id}`}>
              <input type="hidden" name="action" value="cancel" />
              <button className="button secondary">Stop future steps</button>
            </form>
          )}
          <Link
            className="button secondary"
            href={`/approvals/${j.operation_id}`}
          >
            View approved request
          </Link>
        </div>
        <p className="muted">
          A paused job keeps its completed changes and waits for you. Stopping
          prevents future steps; a write already in flight may finish, and
          completed changes are not undone.
        </p>
      </section>
    </div>
  );
}
