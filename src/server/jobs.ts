import { atomic, get, getOwned, list, ref } from "./store";
import {
  operation,
  checkSnapshots,
  type Step,
  type Snapshot,
} from "./operations";
import { youtube } from "./youtube";
import { AppError } from "./errors";
import { applyStep, positionAfter, type Results } from "./steps";
import { deleteOperation } from "./accounts";
import { verifyChanges, inspectStep } from "./playlists/verify";
import { randomUUID } from "node:crypto";
// Rejections that will happen again on a retry, so a user may skip past them.
const SKIPPABLE = new Set([
  "youtube_error",
  "video_not_found",
  "duplicate_video",
  "playlist_full",
]);
export async function job(userId: string, id: string) {
  const j = await getOwned("app_jobs", id, userId);
  if (
    j.checkpoint_version !== 1 ||
    new Date(j.expires_at).getTime() <= Date.now() ||
    ["completed", "cancelled"].includes(j.status)
  )
    throw new AppError(
      "job_unavailable",
      "This unfinished job is unavailable.",
      404,
    );
  const { lease_token, checkpoint_version, ...publicJob } = j;
  // Jobs started before progress was recorded have no total.
  if (j.total === undefined) return publicJob;
  const remaining = j.total - j.cursor;
  return {
    ...publicJob,
    remaining,
  };
}
export async function start(userId: string, id: string) {
  const op = await operation(userId, id),
    existing = await get("app_jobs", id);
  if (existing) {
    if (existing.user_id !== userId)
      throw new AppError("job_unavailable", "This job is unavailable.", 404);
    return resume(userId, id);
  }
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
      current.status !== "ready" ||
      current.checkpoint_version !== 1 ||
      new Date(current.expires_at).getTime() <= Date.now()
    )
      throw new AppError(
        "operation_unavailable",
        "This unfinished operation is unavailable.",
        404,
      );
    if (connection.status !== "active")
      throw new AppError(
        "connection_required",
        "Reconnect Google before starting.",
        403,
      );
    tx.update(ref("app_operations", id), {
      status: "running",
    });
    tx.create(ref("app_jobs", id), {
      id,
      user_id: userId,
      operation_id: id,
      connection_id: op.connection_id,
      status: "paused",
      cursor: 0,
      total: current.steps.length,
      checkpoint_version: 1,
      expires_at: current.expires_at,
      skipped: 0,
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
  results: Results,
) {
  const snapshots = structuredClone(initial);
  for (let i = 0; i < results.length; i++)
    applyStep(snapshots, steps, i, results);
  return snapshots;
}
// The step as it will be sent: the new playlist's ID and the position filled
// in from what the playlists hold now.
function prepare(
  steps: Step[],
  cursor: number,
  expected: Snapshot[],
  results: Results,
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
  // Its earlier half was skipped, so this one must not happen.
  const unneeded = step.requires !== undefined && !results[step.requires];
  if (!unneeded && step.after !== undefined) {
    const snippet = step.body!.snippet;
    const ids =
      expected.find((x) => x.playlistId === snippet.playlistId)?.ids || [];
    snippet.position = positionAfter(
      step.after,
      ids.filter((x) => x !== step.body!.id),
      steps,
      results,
    );
  }
  return { step, unneeded };
}
const recordsOf = async (id: string) =>
  (await list("app_job_steps", [["job_id", "==", id]], 2001)).sort(
    (a, b) => a.position - b.position,
  );
const resultsOf = (records: Record<string, any>[]): Results =>
  records.map((x) => (x.status === "skipped" ? null : x.result));
export async function resume(
  userId: string,
  id: string,
  { skipFailed = false } = {},
) {
  const j = await job(userId, id);
  if (j.status === "needs_review") return j;
  const token = randomUUID();
  const claimed = await atomic(async (tx) => {
    const current = await getOwned("app_jobs", id, userId, tx);
    if (
      !["paused", "running", "uncertain"].includes(current.status) ||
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
  let finished:
    | {
        id: string;
        jobId: string;
        status: "completed";
        cursor: number;
        total: number;
        remaining: number;
        skipped: number;
        verification: Awaited<ReturnType<typeof verifyChanges>> | undefined;
        result?: Results[number];
      }
    | undefined;
  try {
    const op = await operation(userId, j.operation_id),
      steps = op.steps as Step[];
    const records = await recordsOf(id);
    // A write that was sent and never answered.
    const lost =
      records.length === cursor + 1 && records[cursor].status === "dispatching"
        ? records.pop()
        : undefined;
    if (
      records.some((x) => !["completed", "skipped"].includes(x.status)) ||
      records.length !== cursor
    )
      throw new AppError(
        "write_uncertain",
        "A previous write needs review before retrying.",
        409,
      );
    const results = resultsOf(records);
    const expected = expectedSnapshots(op.snapshot || [], steps, results);
    if (lost) {
      const { step, unneeded } = prepare(steps, cursor, expected, results);
      const outcome = unneeded
        ? ({ state: "not_applied", repeatable: true } as const)
        : await inspectStep(userId, j.connection_id, step, expected);
      if (outcome.state === "applied") {
        results.push(outcome.result);
        applyStep(expected, steps, cursor, results);
        await atomic(async (tx) => {
          const current = await getOwned("app_jobs", id, userId, tx);
          if (current.lease_token !== token || current.status === "cancelled")
            throw new AppError(
              "lease_lost",
              "Another request owns this job.",
              409,
            );
          tx.update(ref("app_job_steps", lost.id), {
            status: "completed",
            result: outcome.result,
          });
          tx.update(ref("app_jobs", id), { cursor: cursor + 1 });
        });
        cursor++;
      } else if (outcome.state === "not_applied" && outcome.repeatable)
        await ref("app_job_steps", lost.id).delete();
      else
        throw new AppError(
          "write_uncertain",
          "The last write could not be confirmed. Check YouTube before sending it again.",
          409,
        );
    }
    if (cursor < steps.length)
      await checkSnapshots(userId, j.connection_id, expected);
    let skipped = Number(claimed.skipped || 0);
    const deadline = Date.now() + 40000;
    for (
      let count = 0;
      cursor < steps.length && count < 20 && Date.now() < deadline;
      count++, cursor++
    ) {
      const { step, unneeded } = prepare(steps, cursor, expected, results);
      const stepId = id + "_" + cursor;
      await atomic(async (tx) => {
        const active = await getOwned("app_jobs", id, userId, tx),
          prior = await get("app_job_steps", stepId, tx);
        if (active.status === "cancelled")
          throw new AppError("cancelled", "The job was cancelled.");
        if (
          active.lease_token !== token ||
          new Date(active.lease_until).getTime() <= Date.now() ||
          new Date(active.expires_at).getTime() <= Date.now()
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
          checkpoint_version: 1,
          created_at: new Date(),
        });
      });
      let result: Record<string, any> | null = null,
        rejected: string | undefined;
      try {
        if (!unneeded)
          result = await youtube(
            userId,
            j.connection_id,
            step.path,
            step.params,
            step.method,
            step.body,
          );
      } catch (error) {
        if (
          skipFailed &&
          error instanceof AppError &&
          SKIPPABLE.has(error.code)
        )
          rejected = error.code;
        else {
          if (error instanceof AppError && error.code !== "write_uncertain")
            await ref("app_job_steps", stepId).delete();
          throw error;
        }
      }
      results.push(result);
      applyStep(expected, steps, cursor, results);
      if (!result) skipped++;
      await atomic(async (tx) => {
        const current = await getOwned("app_jobs", id, userId, tx);
        if (current.lease_token !== token || current.status === "cancelled")
          throw new AppError(
            "lease_lost",
            "Another request owns this job.",
            409,
          );
        // The next step needs the YouTube ID, not the full API response.
        const checkpointResult = result?.id ? { id: result.id } : {};
        tx.update(
          ref("app_job_steps", stepId),
          result
            ? { status: "completed", result: checkpointResult }
            : { status: "skipped", ...(rejected && { error: rejected }) },
        );
        tx.update(ref("app_jobs", id), {
          cursor: cursor + 1,
          skipped,
          updated_at: new Date(),
        });
      });
    }
    const verification =
      cursor === steps.length
        ? await verifyChanges(userId, j.connection_id, steps, expected, results)
        : undefined;
    const completed = await atomic(async (tx) => {
      const current = await getOwned("app_jobs", id, userId, tx);
      if (current.lease_token !== token || current.status === "cancelled")
        return false;
      tx.update(ref("app_jobs", id), {
        status: cursor === steps.length ? "completed" : "paused",
        lease_until: null,
        error: null,
        updated_at: new Date(),
      });
      return cursor === steps.length;
    });
    if (completed)
      finished = {
        id,
        jobId: id,
        status: "completed",
        cursor,
        total: steps.length,
        remaining: 0,
        skipped,
        verification,
        ...(steps.length === 1 && { result: results[0] }),
      };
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
  if (finished) {
    await deleteOperation(id);
    return finished;
  }
  const current = await getOwned("app_jobs", id, userId);
  if (current.status === "cancelled" && current.lease_token === token) {
    await deleteOperation(id);
    return { id, jobId: id, status: "cancelled" };
  }
  return { ...(await job(userId, id)), jobId: id };
}
export async function cancel(userId: string, id: string) {
  const active = await atomic(async (tx) => {
    const current = await getOwned("app_jobs", id, userId, tx);
    if (
      current.checkpoint_version !== 1 ||
      ["completed", "cancelled"].includes(current.status)
    )
      throw new AppError(
        "job_unavailable",
        "This unfinished job is unavailable.",
        404,
      );
    tx.update(ref("app_jobs", id), { status: "cancelled" });
    return (
      current.lease_until &&
      new Date(current.lease_until).getTime() > Date.now()
    );
  });
  if (!active) await deleteOperation(id);
  return {
    id,
    jobId: id,
    status: "cancelled",
    message: "Future steps stopped. A write already in flight may finish.",
  };
}
