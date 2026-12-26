import { list, remove, removeWhere, ref } from "@/server/store";
import { safeEqual } from "@/server/security";
import { flushRevocations, disconnect } from "@/server/accounts";
import { accessToken } from "@/server/youtube";
import { AppError } from "@/server/errors";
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
    for (const op of await list(
      "app_operations",
      [["created_at", "<", new Date(Date.now() - 6 * 86400000)]],
      400,
    )) {
      await removeWhere("app_job_steps", [["job_id", "==", op.id]]);
      await remove("app_jobs", op.id);
      await remove("app_operations", op.id);
    }
    await removeWhere("app_direct_requests", [
      ["created_at", "<", new Date(Date.now() - 7 * 86400000)],
    ]);
    await removeWhere("app_usage", [
      ["created_at", "<", new Date(Date.now() - 30 * 86400000)],
    ]);
    await removeWhere("app_quota", [
      ["created_at", "<", new Date(Date.now() - 31 * 86400000)],
    ]);
    await removeWhere("app_request_limits", [
      ["minute", "<", Math.floor(Date.now() / 60000) - 120],
    ]);
    for (const c of await list(
      "app_connections",
      [["last_validated_at", "<", new Date(Date.now() - 86400000)]],
      50,
    )) {
      try {
        await accessToken(c.user_id, c.id);
      } catch (error) {
        if (error instanceof AppError && error.code === "google_revoked")
          await disconnect(c.user_id, c.id);
      }
    }
    await ref("app_maintenance", "daily").set({ last_success_at: now });
    return Response.json({ ok: true });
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
