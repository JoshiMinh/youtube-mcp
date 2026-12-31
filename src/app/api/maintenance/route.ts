import { list, removeWhere, ref } from "@/server/store";
import { safeEqual } from "@/server/security";
import {
  flushRevocations,
  disconnect,
  deleteOperation,
} from "@/server/accounts";
import { accessToken, connection } from "@/server/youtube";
import { AppError } from "@/server/errors";
import { purgeLegacyActivity } from "@/server/activity-retention";
export const maxDuration = 60;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    !safeEqual(request.headers.get("authorization") || "", "Bearer " + secret)
  )
    return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    await flushRevocations();
    const now = new Date();
    await removeWhere("app_google_states", [["expires_at", "<", now]]);
    const legacyActivityPurged = await purgeLegacyActivity();
    const expired = new Date(now.getTime() - 75_000);
    for (const op of await list(
      "app_operations",
      [["expires_at", "<=", expired]],
      100,
    ))
      await deleteOperation(op.id);
    for (const job of await list(
      "app_jobs",
      [["status", "in", ["completed", "cancelled"]]],
      100,
    ))
      if (
        !job.lease_until ||
        new Date(job.lease_until).getTime() <= now.getTime()
      )
        await deleteOperation(job.id);
    for (const c of await list(
      "app_connections",
      [["last_validated_at", "<", new Date(Date.now() - 86400000)]],
      50,
    )) {
      try {
        await accessToken(c.user_id, await connection(c.user_id, c.id));
      } catch (error) {
        if (error instanceof AppError && error.code === "google_revoked")
          await disconnect(c.user_id, c.id);
      }
    }
    await ref("app_maintenance", "daily").set({ last_success_at: now });
    return Response.json({ ok: true, legacyActivityPurged });
  } catch {
    return Response.json(
      {
        error: "maintenance_failed",
        message: "Inspect Firestore connectivity and pending revocation tasks.",
      },
      { status: 503 },
    );
  }
}
