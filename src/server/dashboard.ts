import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { configured } from "./config";
import { sessionIdentity } from "./auth";
import { owned } from "./db";
export async function dashboard() {
  if (!configured()) return null;
  let identity;
  try {
    identity = await sessionIdentity(await headers());
  } catch {
    redirect("/sign-in");
  }
  const result = await owned(identity.userId, async (c) => {
    const connections = (
      await c.query(
        "SELECT id,title,channel_id,status,permissions FROM google_connections WHERE user_id=$1 ORDER BY title",
        [identity.userId],
      )
    ).rows;
    const operations = (
      await c.query(
        "SELECT id,kind,status,created_at,expires_at FROM operations WHERE user_id=$1 AND expires_at>now() ORDER BY created_at DESC LIMIT 20",
        [identity.userId],
      )
    ).rows;
    const jobs = (
      await c.query(
        "SELECT id,status,cursor,error FROM jobs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20",
        [identity.userId],
      )
    ).rows;
    return { identity, connections, operations, jobs };
  });
  return result;
}
