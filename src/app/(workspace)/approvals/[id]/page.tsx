import Link from "next/link";
import { PageHeading } from "@/components/Shell";
import { ownedPage } from "@/server/dashboard";
import { operation } from "@/server/operations";
export const dynamic = "force-dynamic";
export default async function Approval({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id, record: op } = await ownedPage(params, operation);
  return (
    <>
      <PageHeading
        title="Review the changes."
        description="Check the account, exact parameters, and proposed changes before approving."
      />
      <section className="panel padded">
        <div className="panel-title">
          <h2>{op.kind.replaceAll("_", " ")}</h2>
          <span className="tag">{op.status}</span>
        </div>
        <p>
          Account connection: <code>{op.connection_id}</code>
          <br />
          Mutations: <strong>{op.steps.length}</strong> · Estimated write units:{" "}
          <strong>{op.steps.length * 50}</strong>
          <br />
          Approval expires: {new Date(op.expires_at).toUTCString()}
        </p>
        <h3>Exact request</h3>
        <pre>{JSON.stringify(op.parameters, null, 2)}</pre>
        <details>
          <summary>View every API change</summary>
          <pre>{JSON.stringify(op.steps, null, 2)}</pre>
        </details>
        <p className="muted">
          Changes are applied step by step. Completed changes remain if you
          cancel or a limit is reached. A changed playlist needs a fresh
          preview.
        </p>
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
            <button className="button primary">Start approved operation</button>
          </form>
        ) : (
          <Link href="/dashboard" className="button secondary">
            Back to dashboard
          </Link>
        )}
      </section>
    </>
  );
}
