import { owned } from "./db";
import {
  operation,
  checkSnapshots,
  type Step,
  type Snapshot,
} from "./operations";
import { youtube } from "./youtube";
import { AppError } from "./errors";
export async function job(userId: string, id: string) {
  const r = await owned(
    userId,
    async (c) =>
      (
        await c.query(
          "SELECT id,operation_id,connection_id,status,cursor,error,lease_until,created_at,updated_at FROM jobs WHERE id=$1 AND user_id=$2",
          [id, userId],
        )
      ).rows[0],
  );
  if (!r)
    throw new AppError("job_unavailable", "This job is unavailable.", 404);
  return r;
}
export async function start(userId: string, id: string) {
  const op = await operation(userId, id);
  await checkSnapshots(userId, op.connection_id, op.snapshot || []);
  const result = await owned(userId, async (c) => {
    const existing = (
      await c.query(
        "SELECT id FROM jobs WHERE operation_id=$1 AND user_id=$2",
        [id, userId],
      )
    ).rows[0];
    if (existing) return existing.id;
    const claimed = await c.query(
      "UPDATE operations SET status='running' WHERE id=$1 AND user_id=$2 AND status='approved' AND expires_at>now() RETURNING id",
      [id, userId],
    );
    if (!claimed.rowCount)
      throw new AppError(
        "approval_required",
        "Approve this operation in the dashboard before starting it.",
        403,
      );
    return (
      await c.query(
        "INSERT INTO jobs(user_id,operation_id,connection_id) VALUES($1,$2,$3) RETURNING id",
        [userId, id, op.connection_id],
      )
    ).rows[0].id;
  });
  return resume(userId, result);
}
export function expectedSnapshots(
  initial: Snapshot[],
  steps: Step[],
  results: Record<string, any>[],
) {
  const snapshots = structuredClone(initial);
  let newPlaylist: string | undefined;
  for (let i = 0; i < results.length; i++) {
    const s = steps[i],
      r = results[i];
    if (s.path === "playlists" && s.method === "POST") {
      newPlaylist = r.id;
      snapshots.push({ playlistId: r.id, ids: [] });
    }
    if (s.path !== "playlistItems") continue;
    const playlistId =
      s.body?.snippet?.playlistId === "$newPlaylist"
        ? newPlaylist
        : s.body?.snippet?.playlistId;
    if (s.method === "DELETE")
      for (const p of snapshots)
        p.ids = p.ids.filter((id) => id !== s.params.id);
    else {
      const p = snapshots.find((x) => x.playlistId === playlistId);
      if (!p) continue;
      if (s.method === "PUT") p.ids = p.ids.filter((id) => id !== s.body?.id);
      const position = s.body?.snippet?.position ?? p.ids.length;
      p.ids.splice(position, 0, s.method === "PUT" ? s.body!.id : r.id);
    }
  }
  return snapshots;
}
export async function resume(userId: string, id: string) {
  const j = await job(userId, id);
  if (
    ["completed", "cancelled", "needs_review", "uncertain"].includes(j.status)
  )
    return j;
  const leased = await owned(userId, (c) =>
    c.query(
      "UPDATE jobs SET status='running',lease_until=now()+interval '75 seconds',updated_at=now() WHERE id=$1 AND user_id=$2 AND status IN ('paused','running') AND (lease_until IS NULL OR lease_until<now()) RETURNING *",
      [id, userId],
    ),
  );
  if (!leased.rowCount)
    throw new AppError(
      "job_busy",
      "Another request is processing this job.",
      409,
    );
  let cursor = leased.rows[0].cursor as number;
  try {
    const op = await operation(userId, j.operation_id),
      steps = op.steps as Step[];
    const records = await owned(userId, (c) =>
      c.query(
        "SELECT position,status,result FROM job_steps WHERE job_id=$1 ORDER BY position",
        [id],
      ),
    );
    if (records.rows.some((x) => x.status !== "completed"))
      throw new AppError(
        "write_uncertain",
        "A previous request stopped during a write. Review the affected resource before starting a new plan.",
        409,
      );
    const results = records.rows.map((x) => x.result as Record<string, any>);
    await checkSnapshots(
      userId,
      j.connection_id,
      expectedSnapshots(op.snapshot || [], steps, results),
    );
    const deadline = Date.now() + 40000;
    for (
      let count = 0;
      cursor < steps.length && count < 20 && Date.now() < deadline;
      count++, cursor++
    ) {
      const current = await job(userId, id);
      if (current.status === "cancelled") return current;
      const step = structuredClone(steps[cursor]);
      if (step.body?.snippet?.playlistId === "$newPlaylist") {
        const created = results[0]?.id;
        if (!created)
          throw new AppError(
            "write_uncertain",
            "The new playlist identifier needs review.",
          );
        step.body.snippet.playlistId = created;
      }
      await owned(userId, (c) =>
        c.query(
          "INSERT INTO job_steps(job_id,position,status) VALUES($1,$2,'dispatching')",
          [id, cursor],
        ),
      );
      try {
        const result = await youtube(
          userId,
          j.connection_id,
          step.path,
          step.params,
          step.method,
          step.body,
        );
        results.push(result);
        await owned(userId, async (c) => {
          await c.query(
            "UPDATE job_steps SET status='completed',result=$3 WHERE job_id=$1 AND position=$2",
            [id, cursor, JSON.stringify(result)],
          );
          await c.query(
            "UPDATE jobs SET cursor=$3,updated_at=now() WHERE id=$1 AND user_id=$2",
            [id, userId, cursor + 1],
          );
        });
      } catch (error) {
        if (error instanceof AppError && error.code !== "write_uncertain")
          await owned(userId, (c) =>
            c.query(
              "DELETE FROM job_steps WHERE job_id=$1 AND position=$2 AND status='dispatching'",
              [id, cursor],
            ),
          );
        throw error;
      }
    }
    await owned(userId, async (c) => {
      await c.query(
        "UPDATE jobs SET status=$3,lease_until=NULL,error=NULL,updated_at=now() WHERE id=$1 AND user_id=$2 AND status<>'cancelled'",
        [id, userId, cursor === steps.length ? "completed" : "paused"],
      );
      if (cursor === steps.length)
        await c.query(
          "UPDATE operations SET status='completed' WHERE id=$1 AND user_id=$2",
          [j.operation_id, userId],
        );
    });
  } catch (error) {
    const code = error instanceof AppError ? error.code : "write_uncertain";
    await owned(userId, (c) =>
      c.query(
        "UPDATE jobs SET status=$3,error=$4,lease_until=NULL,updated_at=now() WHERE id=$1 AND user_id=$2 AND status<>'cancelled'",
        [
          id,
          userId,
          code === "write_uncertain"
            ? "uncertain"
            : code === "source_changed" || code === "operation_unavailable"
              ? "needs_review"
              : "paused",
          code,
        ],
      ),
    );
  }
  return job(userId, id);
}
export async function cancel(userId: string, id: string) {
  await owned(userId, (c) =>
    c.query(
      "UPDATE jobs SET status='cancelled',updated_at=now() WHERE id=$1 AND user_id=$2 AND status<>'completed'",
      [id, userId],
    ),
  );
  return {
    ...(await job(userId, id)),
    message:
      "Future steps stopped. Any write already in flight may complete. Completed changes remain on YouTube.",
  };
}
