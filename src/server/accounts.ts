import { db, owned } from "./db";
import { unseal } from "./security";
export async function flushRevocations() {
  const tasks = (
    await db().query(
      "SELECT id,token FROM revocation_tasks ORDER BY created_at LIMIT 100",
    )
  ).rows;
  for (const t of tasks) {
    try {
      const r = await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: unseal(t.token) }),
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok || r.status === 400)
        await db().query("DELETE FROM revocation_tasks WHERE id=$1", [t.id]);
    } catch {
      /* Durable task retries at maintenance. No token logging. */
    }
  }
}
export async function disconnect(userId: string, id: string) {
  await owned(userId, async (c) => {
    const row = (
      await c.query(
        "SELECT refresh_token,access_token FROM google_connections WHERE id=$1 AND user_id=$2 FOR UPDATE",
        [id, userId],
      )
    ).rows[0];
    if (!row) return;
    await c.query("INSERT INTO revocation_tasks(token) VALUES($1)", [
      row.refresh_token || row.access_token,
    ]);
    await c.query("DELETE FROM google_connections WHERE id=$1 AND user_id=$2", [
      id,
      userId,
    ]);
    await c.query("DELETE FROM direct_requests WHERE user_id=$1", [userId]);
    await c.query(
      'UPDATE "oauthRefreshToken" SET revoked=now() WHERE "userId"=$1 AND revoked IS NULL',
      [userId],
    );
    await c.query('DELETE FROM "oauthAccessToken" WHERE "userId"=$1', [userId]);
    await c.query('DELETE FROM "oauthConsent" WHERE "userId"=$1', [userId]);
  });
  await flushRevocations();
}
