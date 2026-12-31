import {
  list,
  listOwned,
  create,
  remove,
  removeWhere,
  atomic,
  get,
  getOwned,
  ref,
} from "./store";
import { unseal } from "./security";
import { auth } from "./auth";
export async function revokeConnectors(userId: string) {
  const adapter = (await auth().$context).adapter;
  await adapter.deleteMany({
    model: "oauthConsent",
    where: [{ field: "userId", value: userId }],
  });
  await adapter.updateMany({
    model: "oauthRefreshToken",
    where: [{ field: "userId", value: userId }],
    update: { revoked: new Date() },
  });
  await adapter.deleteMany({
    model: "oauthAccessToken",
    where: [{ field: "userId", value: userId }],
  });
}
export async function flushRevocations() {
  for (const t of await list("app_revocations", [], 50))
    try {
      const r = await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: unseal(t.token) }),
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok || r.status === 400) await remove("app_revocations", t.id);
    } catch {
      /* durable retry; no token logging */
    }
}
// An operation shares its id with its job.
export async function deleteOperation(id: string) {
  await removeWhere("app_job_steps", [["job_id", "==", id]]);
  await atomic(async (tx) => {
    const op = await get("app_operations", id, tx);
    if (op?.request_key) tx.delete(ref("app_direct_requests", op.request_key));
    tx.delete(ref("app_jobs", id));
    tx.delete(ref("app_operations", id));
  });
}
export async function disconnect(userId: string, id: string) {
  await atomic(async (tx) => {
    const row = await getOwned("app_connections", id, userId, tx);
    tx.create(ref("app_revocations", id), {
      id,
      token: row.refresh_token || row.access_token,
      created_at: new Date(),
    });
    tx.delete(ref("app_connections", id));
  });
  await revokeConnectors(userId);
  const operations = (await listOwned("app_operations", userId)).filter(
    (x) => x.connection_id === id,
  );
  for (const op of operations) await deleteOperation(op.id);
  await removeWhere("app_direct_requests", [["user_id", "==", userId]]);
  await removeWhere("app_connection_keys", [["connection_id", "==", id]]);
  await removeWhere("app_backups", [["connection_id", "==", id]]);
  await removeWhere("app_matches", [["connection_id", "==", id]]);
  await flushRevocations();
}
export async function deleteAccount(userId: string) {
  for (const connection of await listOwned("app_connections", userId))
    await disconnect(userId, connection.id);
  const adapter = (await auth().$context).adapter;
  await revokeConnectors(userId);
  // revokeConnectors already removed consents and access tokens.
  for (const model of ["session", "account", "oauthRefreshToken"])
    await adapter.deleteMany({
      model,
      where: [{ field: "userId", value: userId }],
    });
  for (const collection of [
    "app_connections",
    "app_connection_keys",
    "app_operations",
    "app_jobs",
    "app_job_steps",
    "app_direct_requests",
    "app_backups",
    "app_matches",
    "app_google_states",
    "app_usage",
    "app_quota",
    "app_request_limits",
  ])
    await removeWhere(collection, [["user_id", "==", userId]]);
  await adapter.delete({
    model: "user",
    where: [{ field: "id", value: userId }],
  });
}
