// Data for the signed-in pages. Each page asks only for what it shows.
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { configured } from "./config";
import { sessionIdentity } from "./auth";
import { listOwned, type RecordData } from "./store";

// Null on an instance that is not set up yet.
export async function signedIn() {
  if (!configured()) return null;
  try {
    return await sessionIdentity(await headers());
  } catch {
    redirect("/sign-in");
  }
}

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

const newest = (rows: RecordData[]) =>
  rows
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )
    .slice(0, 20);

export async function activity(userId: string) {
  const [operations, jobs] = await Promise.all([
    listOwned("app_operations", userId),
    listOwned("app_jobs", userId),
  ]);
  return {
    operations: newest(
      operations.filter((x) => new Date(x.expires_at).getTime() > Date.now()),
    ),
    jobs: newest(jobs),
  };
}

// For /thing/[id] pages: 404 unless the signed-in user owns the record.
export async function ownedPage<T>(
  params: Promise<{ id: string }>,
  load: (userId: string, id: string) => Promise<T>,
) {
  const identity = await signedIn(),
    { id } = await params;
  if (!identity || !z.uuid().safeParse(id).success) notFound();
  try {
    return { id, record: await load(identity.userId, id) };
  } catch {
    notFound();
  }
}
