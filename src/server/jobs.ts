import { atomic, get, getOwned, list, create, update, ref } from "./store";
import {
  operation,
  checkSnapshots,
  type Step,
  type Snapshot,
} from "./operations";
import { youtube } from "./youtube";
import { AppError } from "./errors";
import { randomUUID } from "node:crypto";
export async function job(userId: string, id: string) {
  const j = await getOwned("app_jobs", id, userId);
  const { lease_token, ...publicJob } = j;
  return publicJob;
}
export async function start(userId: string, id: string) {
  const op = await operation(userId, id),
    existing = await get("app_jobs", id);
  if (existing) {
    if (existing.user_id !== userId)
      throw new AppError("job_unavailable", "This job is unavailable.", 404);
    return resume(userId, id);
  }
  await checkSnapshots(userId, op.connection_id, op.snapshot || []);
  await atomic(async (tx) => {
    const current = await getOwned("app_operations", id, userId, tx),
      already = await get("app_jobs", id, tx),
      connection = await getOwned(
        "app_connections",
        op.connection_id,
        userId,
        tx,
      );
    if (already) return;
    if (
      current.status !== "approved" ||
      new Date(current.expires_at).getTime() <= Date.now()
    )
      throw new AppError(
        "approval_required",
        "Approve this operation in the dashboard before starting it.",
        403,
      );
    if (connection.status !== "active")
      throw new AppError(
        "connection_required",
        "Reconnect Google before starting.",
        403,
      );
    tx.update(ref("app_operations", id), { status: "running" });
    tx.create(ref("app_jobs", id), {
      id,
      user_id: userId,
      operation_id: id,
      connection_id: op.connection_id,
      status: "paused",
      cursor: 0,
      lease_until: null,
      lease_token: null,
      created_at: new Date(),
      updated_at: new Date(),
    });
  });
  return resume(userId, id);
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
  const token = randomUUID();
  const claimed = await atomic(async (tx) => {
    const current = await getOwned("app_jobs", id, userId, tx);
    if (
      !["paused", "running"].includes(current.status) ||
      (current.lease_until &&
        new Date(current.lease_until).getTime() > Date.now())
    )
      throw new AppError(
        "job_busy",
        "Another request is processing this job.",
        409,
      );
    tx.update(ref("app_jobs", id), {
      status: "running",
      lease_token: token,
      lease_until: new Date(Date.now() + 75000),
      updated_at: new Date(),
    });
    return current;
  });
  let cursor = Number(claimed.cursor);
  try {
    const op = await operation(userId, j.operation_id),
      steps = op.steps as Step[];
    const records = (
      await list("app_job_steps", [["job_id", "==", id]], 2001)
    ).sort((a, b) => a.position - b.position);
    if (
      records.some((x) => x.status !== "completed") ||
      records.length !== cursor
    )
      throw new AppError(
        "write_uncertain",
        "A previous write needs review before retrying.",
        409,
      );
    const results = records.map((x) => x.result);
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
      const step = structuredClone(steps[cursor]);
      if (step.body?.snippet?.playlistId === "$newPlaylist") {
        if (!results[0]?.id)
          throw new AppError(
            "write_uncertain",
            "The new playlist identifier needs review.",
          );
        step.body.snippet.playlistId = results[0].id;
      }
      const stepId = id + "_" + cursor;
      await atomic(async (tx) => {
        const active = await getOwned("app_jobs", id, userId, tx),
          prior = await get("app_job_steps", stepId, tx);
        if (active.status === "cancelled")
          throw new AppError("cancelled", "The job was cancelled.");
        if (
          active.lease_token !== token ||
          new Date(active.lease_until).getTime() <= Date.now()
        )
          throw new AppError(
            "lease_lost",
            "Another request owns this job.",
            409,
          );
        if (prior)
          throw new AppError(
            "write_uncertain",
            "This step may already have been dispatched.",
            409,
          );
        tx.update(ref("app_jobs", id), {
          lease_until: new Date(Date.now() + 75000),
        });
        tx.create(ref("app_job_steps", stepId), {
          id: stepId,
          job_id: id,
          user_id: userId,
          position: cursor,
          status: "dispatching",
          created_at: new Date(),
        });
      });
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
        await atomic(async (tx) => {
          const current = await getOwned("app_jobs", id, userId, tx);
          tx.update(ref("app_job_steps", stepId), {
            status: "completed",
            result,
          });
          if (current.lease_token === token)
            tx.update(ref("app_jobs", id), {
              cursor: cursor + 1,
              updated_at: new Date(),
            });
        });
      } catch (error) {
        if (error instanceof AppError && error.code !== "write_uncertain")
          await ref("app_job_steps", stepId).delete();
        throw error;
      }
    }
    await atomic(async (tx) => {
      const current = await getOwned("app_jobs", id, userId, tx);
      if (current.lease_token !== token || current.status === "cancelled")
        return;
      tx.update(ref("app_jobs", id), {
        status: cursor === steps.length ? "completed" : "paused",
        lease_until: null,
        error: null,
        updated_at: new Date(),
      });
      if (cursor === steps.length)
        tx.update(ref("app_operations", j.operation_id), {
          status: "completed",
        });
    });
  } catch (error) {
    const code = error instanceof AppError ? error.code : "write_uncertain";
    await atomic(async (tx) => {
      const current = await getOwned("app_jobs", id, userId, tx);
      if (current.lease_token !== token || current.status === "cancelled")
        return;
      tx.update(ref("app_jobs", id), {
        status:
          code === "write_uncertain"
            ? "uncertain"
            : ["source_changed", "operation_unavailable"].includes(code)
              ? "needs_review"
              : "paused",
        error: code,
        lease_until: null,
        updated_at: new Date(),
      });
    });
  }
  return job(userId, id);
}
export async function cancel(userId: string, id: string) {
  await atomic(async (tx) => {
    const current = await getOwned("app_jobs", id, userId, tx);
    if (current.status !== "completed")
      tx.update(ref("app_jobs", id), {
        status: "cancelled",
        updated_at: new Date(),
      });
  });
  return {
    ...(await job(userId, id)),
    message:
      "Future steps stopped. A write already in flight may complete. Completed changes remain on YouTube.",
  };
}
