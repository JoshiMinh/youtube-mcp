import { AuthForm } from "@/components/AuthForm";
import { auth } from "@/server/auth";
import { configured } from "@/server/config";
import { toQuery, type SearchParams } from "@/server/security";
import { headers } from "next/headers";
import { Suspense } from "react";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function Consent({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const all = toQuery(await searchParams);
  const signed = all.get("oauth_query") || all.toString();
  if (
    !configured() ||
    !(await verifyOAuthQueryParams(signed, process.env.BETTER_AUTH_SECRET!))
  )
    notFound();
  const query = new URLSearchParams(signed),
    params = { client_id: query.get("client_id"), scope: query.get("scope") };
  const session = await auth().api.getSession({ headers: await headers() });
  return (
    <div className="narrow">
      <section className="panel panel-body">
        <h1>Allow this assistant?</h1>
        <p className="muted">
          Review the request before it can use your YouTube MCP account. Google
          tokens stay on this server.
        </p>
        <dl className="facts">
          <div>
            <dt>Client</dt>
            <dd>
              <code>
                {params.client_id ||
                  "The client identified in your authorization request"}
              </code>
            </dd>
          </div>
          <div>
            <dt>Requested scopes</dt>
            <dd>
              <code>
                {params.scope || "Shown by the validated authorization flow"}
              </code>
            </dd>
          </div>
        </dl>
        <p>
          Read tools can share your YouTube data with this assistant. Write
          access allows requested single additions, likes, and subscriptions;
          sensitive changes still need your approval.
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
    </div>
  );
}
