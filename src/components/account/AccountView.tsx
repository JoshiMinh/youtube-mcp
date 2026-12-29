// The signed-in account page, given its data: what happens on the left,
// what you look up on the right.
import { ConnectionGuide } from "@/components/ConnectionGuide";
import { Activity, Stats } from "./Overview";
import { Credentials } from "./Credentials";
import { Usage } from "./Usage";
import type { activity, connections } from "@/server/dashboard";
import type { usage } from "@/server/quota";

const sections = [
  ["overview", "Overview"],
  ["credentials", "Credentials"],
  ["connect", "Connect"],
  ["usage", "Usage"],
];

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
  return (
    <>
      <nav className="jump-links" aria-label="Account sections">
        {sections.map(([id, label]) => (
          <a href={`#${id}`} key={id}>
            {label}
          </a>
        ))}
      </nav>
      <Stats accounts={accounts.length} activity={recent} />
      <div className="account-grid">
        <div className="column">
          <Activity activity={recent} />
          <Credentials accounts={accounts} />
        </div>
        <div className="column">
          <ConnectionGuide origin={origin} />
          <Usage values={counts} />
        </div>
      </div>
    </>
  );
}
