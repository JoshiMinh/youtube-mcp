import Link from "next/link";
import type { activity as loadActivity } from "@/server/dashboard";

type Recent = Awaited<ReturnType<typeof loadActivity>>;

const label = (value: string) => value.replaceAll("_", " ");

export function Stats({
  accounts,
  activity,
}: {
  accounts: number;
  activity: Recent;
}) {
  const stats = [
    ["Connected channels", accounts],
    [
      "Pending approvals",
      activity.operations.filter((x) => x.status === "pending").length,
    ],
    [
      "Open playlist jobs",
      activity.jobs.filter(
        (x) => !["completed", "cancelled"].includes(x.status),
      ).length,
    ],
  ] as const;
  return (
    <section id="overview" aria-labelledby="overview-heading">
      <h2 id="overview-heading" className="visually-hidden">
        Overview
      </h2>
      <dl className="stats">
        {stats.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Activity({ activity }: { activity: Recent }) {
  const rows = [
    ...activity.operations.map((op) => ({
      id: op.id,
      name: label(op.kind),
      status: op.status,
      href: `/approvals/${op.id}`,
      action: "Review",
    })),
    ...activity.jobs.map((j) => ({
      id: `job-${j.id}`,
      name: `Playlist job, ${j.cursor} ${j.cursor === 1 ? "step" : "steps"} done`,
      status: j.status,
      href: `/jobs/${j.id}`,
      action: "View",
    })),
  ];
  return (
    <section className="panel" aria-labelledby="activity-heading">
      <div className="panel-heading">
        <h2 id="activity-heading">Approvals & playlist jobs</h2>
        <Link href="/docs#permissions" className="text-link">
          How approval works
        </Link>
      </div>
      {!rows.length ? (
        <p className="panel-empty">
          Nothing waiting. Changes your assistant proposes appear here.
        </p>
      ) : (
        <ul className="rows">
          {rows.map((row) => (
            <li className="row" key={row.id}>
              <span className="row-title">{row.name}</span>
              <span className="tag">{label(row.status)}</span>
              <Link href={row.href} className="text-link">
                {row.action}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
