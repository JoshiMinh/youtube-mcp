// The signed-in account page, given its data: what needs doing in the middle,
// section links and today's allowance on the side.
import { ConnectionGuide } from "@/components/ConnectionGuide";
import { Activity } from "./Overview";
import { Credentials } from "./Credentials";
import { Usage } from "./Usage";
import { toTasks } from "./tasks";
import type { activity, connections } from "@/server/dashboard";
import type { usage } from "@/server/quota";

export function AccountView({
  accounts,
  recent,
  counts,
  origin,
}: {
  accounts: Awaited<ReturnType<typeof connections>>;
  recent: Awaited<ReturnType<typeof activity>>;
  counts: Awaited<ReturnType<typeof usage>>;
  origin: string;
}) {
  const tasks = toTasks(recent);
  const waiting = tasks.filter((task) => task.open).length;
  const sections = [
    ["overview", "Activity", waiting],
    ["credentials", "Channels", accounts.length],
    ["connect", "Assistants", 0],
  ] as const;
  return (
    <div className="studio">
      <nav className="studio-nav" aria-label="Account sections">
        {sections.map(([id, label, count]) => (
          <a href={`#${id}`} key={id}>
            {label}
            {count > 0 && <span>{count}</span>}
          </a>
        ))}
      </nav>
      <div className="studio-main">
        <Activity tasks={tasks} />
        <Credentials accounts={accounts} />
        <ConnectionGuide origin={origin} />
      </div>
      <Usage values={counts} />
    </div>
  );
}
