import { db, owned } from "@/server/db";
import { safeEqual } from "@/server/security";
import { flushRevocations, disconnect } from "@/server/accounts";
import { accessToken } from "@/server/youtube";
import { AppError } from "@/server/errors";
export const maxDuration = 60;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    !safeEqual(request.headers.get("authorization") || "", `Bearer ${secret}`)
  )
    return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    await flushRevocations();
    await db().query("DELETE FROM google_states WHERE expires_at<now()");
    await db().query(
      "DELETE FROM operations WHERE expires_at<now()-interval '7 days'",
    );
    await db().query(
      "UPDATE operations SET status='expired',snapshot=NULL WHERE expires_at<now() AND status IN ('pending','approved')",
    );
    await db().query(
      "DELETE FROM direct_requests WHERE created_at<now()-interval '7 days'",
    );
    await db().query(
      "DELETE FROM api_usage_events WHERE created_at<now()-interval '30 days'",
    );
    await db().query(
      "DELETE FROM audit_events WHERE created_at<now()-interval '30 days'",
    );
    await db().query("DELETE FROM quota_buckets WHERE day<current_date-31");
    const connections = (
      await db().query(
        "SELECT id,user_id FROM google_connections WHERE last_validated_at<now()-interval '1 day' LIMIT 100",
      )
    ).rows;
    for (const c of connections) {
      try {
        await accessToken(c.user_id, c.id);
      } catch (error) {
        if (error instanceof AppError && error.code === "google_revoked")
          await disconnect(c.user_id, c.id);
      }
    }
    await db().query(
      "INSERT INTO maintenance_state(id,last_success_at) VALUES('daily',now()) ON CONFLICT(id) DO UPDATE SET last_success_at=now()",
    );
    return Response.json({ ok: true });
  } catch {
    return Response.json(
      {
        error: "maintenance_failed",
        message:
          "Inspect database connectivity and revocation tasks. No secrets were logged.",
      },
      { status: 503 },
    );
  }
}
