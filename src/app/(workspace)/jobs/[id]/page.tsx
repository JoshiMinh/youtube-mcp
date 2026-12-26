import Link from "next/link";
import { PageHeading } from "@/components/Shell";
import { dashboard } from "@/server/dashboard";
import { job } from "@/server/jobs";
import { notFound } from "next/navigation";
import { z } from "zod";
export const dynamic = "force-dynamic";
export default async function Job({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const data = await dashboard(),
    id = (await params).id;
  if (!data || !z.uuid().safeParse(id).success) notFound();
  let j;
  try {
    j = await job(data.identity.userId, id);
  } catch {
    notFound();
  }
  return (
    <>
      <PageHeading
        eyebrow="PROGRESS, SAVED"
        title="One step at a time."
        description="A paused job keeps its completed changes. You decide when to resume."
      />
      <section className="panel padded">
        <div className="panel-title">
          <h2>Playlist operation</h2>
          <span className="tag">{j.status}</span>
        </div>
        <p>
          <strong>{j.cursor}</strong> API steps completed.
        </p>
        {j.error && (
          <p className="error-text">
            Last status: {j.error}.{" "}
            {j.status === "uncertain"
              ? "A write may have completed before its response was lost. Inspect the affected resource and create a fresh plan; automatic retry is blocked."
              : "Check your permissions and allowance before resuming."}
          </p>
        )}
        <div className="button-row">
          {j.status === "paused" && (
            <form method="post" action={`/api/jobs/${id}`}>
              <input type="hidden" name="action" value="resume" />
              <button className="button primary">Resume next chunk</button>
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
          Cancellation stops future steps. A write already in flight may finish,
          and completed changes are not automatically undone.
        </p>
      </section>
    </>
  );
}
