import { ConnectionGuide } from "@/components/ConnectionGuide";
import { Credentials } from "./Credentials";
import type { connections } from "@/server/dashboard";

export function AccountView({
  accounts,
  origin,
}: {
  accounts: Awaited<ReturnType<typeof connections>>;
  origin: string;
}) {
  return (
    <div className="account-grid visitor">
      <Credentials accounts={accounts} />
      <ConnectionGuide origin={origin} />
    </div>
  );
}
