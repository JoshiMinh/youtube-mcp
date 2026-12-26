import { PageHeading } from "@/components/Shell";
import { SetupNotice } from "@/components/SetupNotice";
import { dashboard } from "@/server/dashboard";
import { usage } from "@/server/quota";
import { limit } from "@/server/config";
import { Icon } from "@/components/Icon";
export const dynamic = "force-dynamic";
export default async function Usage() {
  const data = await dashboard(),
    values = data ? await usage(data.identity.userId) : [];
  return (
    <>
      <PageHeading
        eyebrow="NO SURPRISES"
        title="A little visibility goes a long way."
        description="Track your service allowance and know when it’s time to pause."
      />
      {!data && <SetupNotice />}
      <div className="two-columns">
        {[
          [
            "search",
            "Search calls",
            limit("USER_SEARCH_LIMIT", 5),
            "Every search page counts as one call.",
          ],
          [
            "general",
            "General API units",
            limit("USER_GENERAL_LIMIT", 1000),
            "Most reads cost 1 unit; supported writes typically cost 50.",
          ],
        ].map(([bucket, title, cap, description]) => {
          const used = Number(
            values.find((v) => v.bucket === bucket)?.used || 0,
          );
          return (
            <section className="panel padded usage-card" key={bucket}>
              <div className="panel-title">
                <h2>{title}</h2>
                <Icon name="chart" />
              </div>
              <p className="usage-number">
                {used}
                <span>/ {cap} daily</span>
              </p>
              <progress
                max={Number(cap)}
                value={used}
                aria-label={String(title)}
              />
              <p className="muted">{description}</p>
              <span className="tag">RESETS AT MIDNIGHT PACIFIC TIME</span>
            </section>
          );
        })}
      </div>
      <section className="panel padded">
        <h2>How the allowance works</h2>
        <div className="explanation-grid">
          <div>
            <h3>Your personal limit</h3>
            <p>
              Each user has a daily search and general-unit allowance. The
              service reserves units before sending a request.
            </p>
          </div>
          <div>
            <h3>A shared project limit</h3>
            <p>
              The managed Google project has its own total quota. The global
              safeguard can pause access before your personal limit is reached.
            </p>
          </div>
          <div>
            <h3>Progress stays saved</h3>
            <p>
              Large playlist jobs pause at limits. Resume them from the
              dashboard or ask your assistant after the allowance resets.
            </p>
          </div>
        </div>
      </section>
      <div className="notice subtle">
        <Icon name="chart" />
        <div>
          <strong>Usage is an estimate, not a Google billing report.</strong>
          <p>
            Failed requests may consume units. Work outside this instance and
            Google-side quota adjustments are not reflected here. Google’s Cloud
            Console is authoritative for project totals.
          </p>
        </div>
      </div>
    </>
  );
}
