import { getOwned, create, atomic, get, update, ref } from "./store";
import { youtube, playlistItems, connection } from "./youtube";
import { digest } from "./security";
import { AppError } from "./errors";
import { appUrl } from "./config";
export type Step = {
  path: string;
  method: "POST" | "PUT" | "DELETE";
  params: Record<string, unknown>;
  body?: Record<string, any>;
};
export type Snapshot = { playlistId: string; ids: string[] };
export async function snapshot(
  userId: string,
  connectionId: string,
  playlistId: string,
): Promise<Snapshot> {
  return {
    playlistId,
    ids: (await playlistItems(userId, connectionId, playlistId)).map((x) =>
      String(x.id),
    ),
  };
}
export async function ownedPlaylist(
  userId: string,
  connectionId: string,
  playlistId: string,
) {
  const conn = await connection(userId, connectionId),
    data = await youtube(userId, connectionId, "playlists", {
      id: playlistId,
      part: "snippet,status",
    });
  const p = data.items?.[0];
  if (!p || p.snippet.channelId !== conn.channel_id)
    throw new AppError(
      "not_owned",
      "You can only change playlists owned by the selected channel.",
      403,
    );
  return p;
}
export async function propose(
  userId: string,
  connectionId: string,
  kind: string,
  parameters: unknown,
  steps: Step[],
  snapshots: Snapshot[] = [],
) {
  await connection(userId, connectionId);
  const data = {
    user_id: userId,
    connection_id: connectionId,
    kind,
    parameters,
    snapshot: snapshots,
    steps,
    digest: digest({ kind, parameters, steps, snapshots }),
    status: "pending",
    expires_at: new Date(Date.now() + 86400000),
  };
  if (Buffer.byteLength(JSON.stringify(data)) > 800000)
    throw new AppError(
      "plan_too_large",
      "Use smaller source playlists; this preview exceeds the pilot document limit.",
    );
  const op = await atomic(async (tx) => {
    await getOwned("app_connections", connectionId, userId, tx);
    return create("app_operations", data, undefined, tx);
  });
  return {
    status: "approval_required",
    operationId: op.id,
    reviewUrl: appUrl() + "/approvals/" + op.id,
    expiresAt: data.expires_at,
    estimatedMutationUnits: steps.length * 50,
    changes: steps.length,
  };
}
export async function operation(userId: string, id: string) {
  const op = await getOwned("app_operations", id, userId);
  if (new Date(op.expires_at).getTime() <= Date.now())
    throw new AppError(
      "operation_unavailable",
      "The operation does not exist or expired.",
      404,
    );
  return op;
}
export async function approve(userId: string, id: string) {
  const op = await operation(userId, id);
  await checkSnapshots(userId, op.connection_id, op.snapshot || []);
  await atomic(async (tx) => {
    const current = await getOwned("app_operations", id, userId, tx);
    if (
      current.status !== "pending" ||
      new Date(current.expires_at).getTime() <= Date.now()
    )
      throw new AppError(
        "approval_unavailable",
        "This operation is no longer awaiting approval.",
      );
    tx.update(ref("app_operations", id), {
      status: "approved",
      approved_at: new Date(),
    });
  });
}
export async function checkSnapshots(
  userId: string,
  connectionId: string,
  snapshots: Snapshot[],
) {
  for (const expected of snapshots)
    if (
      JSON.stringify(
        (await snapshot(userId, connectionId, expected.playlistId)).ids,
      ) !== JSON.stringify(expected.ids)
    )
      throw new AppError(
        "source_changed",
        "The playlist changed after preview. Create and approve a new plan.",
        409,
      );
}
export async function directWrite(
  userId: string,
  connectionId: string,
  requestId: string,
  step: Step,
) {
  const hash = digest({ connectionId, step }),
    id = digest({ userId, requestId });
  const old = await atomic(async (tx) => {
    const prior = await get("app_direct_requests", id, tx);
    if (prior) return prior;
    tx.create(ref("app_direct_requests", id), {
      id,
      user_id: userId,
      connection_id: connectionId,
      request_digest: hash,
      status: "dispatching",
      created_at: new Date(),
    });
    return null;
  });
  if (old) {
    if (old.request_digest !== hash)
      throw new AppError(
        "idempotency_conflict",
        "Use a new requestId for different parameters.",
        409,
      );
    if (old.status === "completed") return old.result;
    throw new AppError(
      "write_uncertain",
      "This request may already have been sent. Inspect YouTube before making a new request.",
      409,
    );
  }
  try {
    const result = await youtube(
      userId,
      connectionId,
      step.path,
      step.params,
      step.method,
      step.body,
    );
    await update("app_direct_requests", id, { status: "completed", result });
    return result;
  } catch (error) {
    await update("app_direct_requests", id, {
      status:
        error instanceof AppError && error.code !== "write_uncertain"
          ? "failed"
          : "uncertain",
    });
    throw error;
  }
}
export async function planPlaylist(
  userId: string,
  connectionId: string,
  input: {
    action: string;
    playlistId: string;
    sourcePlaylistIds?: string[];
    order?: string;
    direction?: string;
    title?: string;
  },
) {
  await ownedPlaylist(userId, connectionId, input.playlistId);
  const original = await playlistItems(userId, connectionId, input.playlistId);
  const snapshots: Snapshot[] = [
    { playlistId: input.playlistId, ids: original.map((x) => String(x.id)) },
  ];
  const steps: Step[] = [];
  if (input.action === "deduplicate") {
    const seen = new Set<string>();
    for (const item of original) {
      const video = item.contentDetails?.videoId;
      if (!video) continue;
      if (seen.has(video))
        steps.push({
          path: "playlistItems",
          method: "DELETE",
          params: { id: item.id },
        });
      seen.add(video);
    }
  } else if (input.action === "sort") {
    const field = input.order || "title";
    const ordered = [...original].sort(
      (a, b) =>
        String(a.snippet?.[field] || "").localeCompare(
          String(b.snippet?.[field] || ""),
        ) * (input.direction === "descending" ? -1 : 1),
    );
    for (let i = 0; i < ordered.length; i++) {
      const item = ordered[i];
      if (!item.contentDetails?.videoId)
        throw new AppError(
          "unavailable_item",
          "Remove unavailable videos before sorting this playlist.",
        );
      steps.push({
        path: "playlistItems",
        method: "PUT",
        params: { part: "snippet" },
        body: {
          id: item.id,
          snippet: {
            playlistId: input.playlistId,
            position: i,
            resourceId: {
              kind: "youtube#video",
              videoId: item.contentDetails.videoId,
            },
          },
        },
      });
    }
  } else if (input.action === "merge") {
    // Preserve every source and write a new private playlist.
    const sourceIds = [
      ...new Set([input.playlistId, ...(input.sourcePlaylistIds || [])]),
    ];
    const videos = new Set<string>();
    for (const id of sourceIds) {
      const items =
        id === input.playlistId
          ? original
          : await playlistItems(userId, connectionId, id);
      if (id !== input.playlistId)
        snapshots.push({ playlistId: id, ids: items.map((x) => String(x.id)) });
      for (const item of items)
        if (item.contentDetails?.videoId)
          videos.add(item.contentDetails.videoId);
    }
    steps.push({
      path: "playlists",
      method: "POST",
      params: { part: "snippet,status" },
      body: {
        snippet: { title: input.title || "Merged playlist" },
        status: { privacyStatus: "private" },
      },
    });
    for (const videoId of videos)
      steps.push({
        path: "playlistItems",
        method: "POST",
        params: { part: "snippet" },
        body: {
          snippet: {
            playlistId: "$newPlaylist",
            resourceId: { kind: "youtube#video", videoId },
          },
        },
      });
  } else
    throw new AppError("invalid_action", "Choose sort, merge, or deduplicate.");
  if (steps.length > 2000)
    throw new AppError(
      "job_too_large",
      "This pilot supports at most 2,000 mutations per job.",
    );
  if (!steps.length) return { status: "no_changes", changes: 0 };
  return propose(
    userId,
    connectionId,
    `playlist_${input.action}`,
    input,
    steps,
    snapshots,
  );
}
