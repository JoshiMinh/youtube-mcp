import { limit } from "@/server/config";
import type { usage } from "@/server/quota";

export function Usage({
  values,
}: {
  values: Awaited<ReturnType<typeof usage>>;
}) {
  const buckets = [
    ["search", "Search calls", limit("USER_SEARCH_LIMIT", 5)],
    ["general", "General API units", limit("USER_GENERAL_LIMIT", 1000)],
  ] as const;
  return (
    <section
      id="usage"
      className="panel studio-usage"
      aria-labelledby="usage-heading"
    >
      <div className="panel-heading">
        <h2 id="usage-heading">Usage today</h2>
      </div>
      <div className="panel-body">
        {buckets.map(([bucket, title, cap]) => {
          const used = Number(
            values.find((v) => v.bucket === bucket)?.used || 0,
          );
          return (
            <div className="meter" key={bucket}>
              <div>
                <span>{title}</span>
                <span>
                  {used} / {cap}
                </span>
              </div>
              <progress max={cap} value={used} aria-label={title} />
            </div>
          );
        })}
        <p className="muted small">Resets at midnight Pacific.</p>
      </div>
      <details className="disclosure">
        <summary>How limits work</summary>
        <div className="disclosure-body">
          <p>
            Each search page is one search call. Most reads cost 1 unit and
            supported writes typically cost 50. Units are reserved before a
            request is sent.
          </p>
          <p>
            The Google project also has a shared total, which can pause access
            before your own limit. Paused playlist jobs keep their progress and
            can be resumed after the reset.
          </p>
          <p>
            These are estimates, not a Google billing report. Failed requests
            may consume units, and Google’s Cloud Console is authoritative.
          </p>
        </div>
      </details>
    </section>
  );
}
