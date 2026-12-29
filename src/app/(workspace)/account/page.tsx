import Link from "next/link";
import { PageHeading } from "@/components/Shell";
import { SetupNotice } from "@/components/SetupNotice";
import { ConnectionGuide } from "@/components/ConnectionGuide";
import { AccountView } from "@/components/account/AccountView";
import { activity, connections, viewer } from "@/server/dashboard";
import { usage } from "@/server/quota";
import { appUrl } from "@/server/config";
export const dynamic = "force-dynamic";
const notices: Record<string, string> = {
  connected: "YouTube account connected.",
  google_denied: "Google access was not granted, so nothing was connected.",
  connection_failed:
    "Google could not connect that account. Check that it has a YouTube channel, then try again.",
};

export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const notice = notices[(await searchParams).notice || ""];
  const { setup, identity } = await viewer();
  const heading = (
    <>
      <PageHeading title="Account" />
      {notice && (
        <div className="notice subtle" role="status">
          <p>{notice}</p>
        </div>
      )}
    </>
  );
  // Visitors get the guide and one next step, not a page of disabled controls.
  if (!identity)
    return (
      <>
        {heading}
        <div className="account-grid visitor">
          <ConnectionGuide origin={appUrl()} />
          {setup ? (
            <SetupNotice id="credentials" />
          ) : (
            <section className="panel" id="credentials">
              <div className="panel-body">
                <h2>Sign in to see your account</h2>
                <p className="muted">
                  Channels, approvals and usage appear after you sign in with an
                  invited Google account.
                </p>
                <Link href="/sign-in" className="button primary">
                  Sign in
                </Link>
              </div>
            </section>
          )}
        </div>
      </>
    );
  const [accounts, recent, counts] = await Promise.all([
    connections(identity.userId),
    activity(identity.userId),
    usage(identity.userId),
  ]);
  return (
    <>
      {heading}
      <AccountView
        accounts={accounts}
        recent={recent}
        counts={counts}
        origin={appUrl()}
      />
    </>
  );
}
