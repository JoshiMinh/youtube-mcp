import { AuthForm } from "@/components/AuthForm";
import { PageHeading } from "@/components/Shell";
import { auth } from "@/server/auth";
import { configured } from "@/server/config";
import { headers } from "next/headers";
import { Suspense } from "react";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function Consent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const raw = await searchParams;
  const signed =
    raw.oauth_query ||
    new URLSearchParams(
      Object.entries(raw).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ).toString();
  if (
    !configured() ||
    !(await verifyOAuthQueryParams(signed, process.env.BETTER_AUTH_SECRET!))
  )
    notFound();
  const query = new URLSearchParams(signed),
    params = { client_id: query.get("client_id"), scope: query.get("scope") };
  const session = await auth().api.getSession({ headers: await headers() });
  return (
    <>
      <PageHeading
        eyebrow="CONNECTOR PERMISSIONS"
        title="Make this connection yours."
        description="Review the request before letting an assistant use your YouTube MCP account."
      />
      <section className="panel padded narrow">
        <h2>Requested access</h2>
        <p className="muted">
          The authorization server validates the signed request and exact
          redirect before issuing a grant. Google tokens remain on this server.
        </p>
        <p>
          <strong>Client:</strong>{" "}
          <code className="wrap">
            {params.client_id ||
              "The client identified in your authorization request"}
          </code>
        </p>
        <p>
          <strong>Requested scopes:</strong>{" "}
          <code className="wrap">
            {params.scope || "Shown by the validated authorization flow"}
          </code>
        </p>
        <p>
          Read tools can share your YouTube data with this assistant. Write
          access allows requested single additions, likes, and subscriptions;
          sensitive changes still need dashboard approval.
        </p>
        <Suspense>
          <AuthForm enabled={Boolean(session)} consent />
        </Suspense>
        {!session && (
          <p className="error-text">
            Sign in through the connector’s authorization flow first.
          </p>
        )}
      </section>
    </>
  );
}
