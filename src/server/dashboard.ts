// Data for the signed-in pages. Each page asks only for what it shows.
import { headers } from "next/headers";
import { configured } from "./config";
import { sessionIdentity } from "./auth";
import { listOwned } from "./store";

// For pages that also show something to signed-out visitors.
export async function viewer() {
  if (!configured()) return { setup: true, identity: null };
  const request = await headers();
  return {
    setup: false,
    identity: await sessionIdentity(request).catch(() => null),
  };
}

export async function connections(userId: string) {
  return (await listOwned("app_connections", userId)).map(
    ({ id, title, channel_id, status, permissions }) => ({
      id,
      title,
      channel_id,
      status,
      permissions,
    }),
  );
}
