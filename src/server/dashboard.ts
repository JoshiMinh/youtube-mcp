import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { configured } from "./config";
import { sessionIdentity } from "./auth";
import { listOwned } from "./store";
export async function dashboard() {
  if (!configured()) return null;
  let identity;
  try {
    identity = await sessionIdentity(await headers());
  } catch {
    redirect("/sign-in");
  }
  const [connections, operations, jobs] = await Promise.all([
    listOwned("app_connections", identity.userId),
    listOwned("app_operations", identity.userId),
    listOwned("app_jobs", identity.userId),
  ]);
  return {
    identity,
    connections: connections.map(
      ({ id, title, channel_id, status, permissions }) => ({
        id,
        title,
        channel_id,
        status,
        permissions,
      }),
    ),
    operations: operations
      .filter((x) => new Date(x.expires_at).getTime() > Date.now())
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )
      .slice(0, 20),
    jobs: jobs
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )
      .slice(0, 20),
  };
}
