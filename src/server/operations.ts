import { getOwned, create, atomic, get, update, ref } from "./store";
import { youtube, playlistItems, connection } from "./youtube";
import { digest } from "./security";
import { AppError } from "./errors";
import { appUrl, limit } from "./config";
import { send, remove, video } from "./steps";
import {
  arrange,
  duplicates,
  sortItems,
  type SortRule,
  type SortField,
} from "./playlists/arrange";
import { toItems, withDetails } from "./playlists/items";
export type Step = {
  path: string;
  method: "POST" | "PUT" | "DELETE";
  params: Record<string, unknown>;
  body?: Record<string, any>;
  // The item this one follows; its position is worked out when sent.
  after?: string | null;
  // Skip this step if that earlier one was skipped.
  requires?: number;
};
// How long a started job stays resumable.
export const JOB_DAYS = 30;
export const MAX_STEPS = 2000;
export function estimate(writes: number) {
  const units = writes * 50;
  return {
    estimatedMutationUnits: units,
    estimatedDays: Math.ceil(units / limit("USER_GENERAL_LIMIT", 1000)),
  };
}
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
  summary?: string[],
) {
  await connection(userId, connectionId);
  if (steps.length > MAX_STEPS)
    throw new AppError(
      "job_too_large",
      "This pilot supports at most 2,000 mutations per job.",
    );
  const cost = estimate(steps.length);
  if (cost.estimatedDays > JOB_DAYS)
    throw new AppError(
      "plan_too_large",
      `This needs about ${cost.estimatedDays} days of your allowance, and a job lasts ${JOB_DAYS}. Split it into smaller changes.`,
    );
  const data = {
    user_id: userId,
    connection_id: connectionId,
    kind,
    parameters,
    snapshot: snapshots,
    steps,
    ...(summary && { summary }),
    digest: digest({ kind, parameters, steps, snapshots }),
    status: "pending",
    expires_at: new Date(Date.now() + 86400000),
  };
  if (Buffer.byteLength(JSON.stringify(data)) > 800000)
    throw new AppError(
      "plan_too_large",
      "Use smaller source playlists; this preview exceeds the pilot document limit.",
    );
  // Retrying a request returns the preview it already made.
  const requestId = (parameters as { requestId?: string } | null)?.requestId;
  const key = requestId && digest({ userId, requestId, proposal: true });
  const request = key && digest({ kind, parameters });
  const op = await atomic(async (tx) => {
    await getOwned("app_connections", connectionId, userId, tx);
    if (key) {
      const prior = await get("app_direct_requests", key, tx);
      if (prior && prior.request_digest !== request)
        throw new AppError(
          "idempotency_conflict",
          "Use a new requestId for different parameters.",
          409,
        );
      const made =
        prior && (await get("app_operations", prior.operation_id, tx));
      if (made) return made;
    }
    const made = await create("app_operations", data, undefined, tx);
    if (key)
      tx.set(ref("app_direct_requests", key), {
        id: key,
        user_id: userId,
        connection_id: connectionId,
        request_digest: request,
        operation_id: made.id,
        created_at: new Date(),
      });
    return made;
  });
  // A retried request may find its preview already approved or started.
  const made: { id: string; status?: string; expires_at?: Date } = op;
  return {
    status:
      made.status && made.status !== "pending"
        ? made.status
        : "approval_required",
    operationId: made.id,
    reviewUrl: appUrl() + "/approvals/" + made.id,
    expiresAt: made.expires_at ?? data.expires_at,
    ...cost,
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
    sortBy?: SortRule[];
    match?: "video" | "song";
    requestId?: string;
  },
) {
  await ownedPlaylist(userId, connectionId, input.playlistId);
  const original = await playlistItems(userId, connectionId, input.playlistId);
  const snapshots: Snapshot[] = [
    { playlistId: input.playlistId, ids: original.map((x) => String(x.id)) },
  ];
  const steps: Step[] = [];
  let summary: string[] | undefined;
  const detailed = () => withDetails(userId, connectionId, toItems(original));
  if (input.action === "deduplicate" && input.match === "song") {
    for (const group of duplicates(await detailed(), "song"))
      for (const item of group.slice(1))
        steps.push(remove("playlistItems", item.id));
  } else if (input.action === "remove_unavailable") {
    for (const item of await detailed())
      if (item.unavailable) steps.push(remove("playlistItems", item.id));
  } else if (input.action === "deduplicate") {
    const seen = new Set<string>();
    for (const item of original) {
      const videoId = item.contentDetails?.videoId;
      if (!videoId) continue;
      if (seen.has(videoId)) steps.push(remove("playlistItems", item.id));
      seen.add(videoId);
    }
  } else if (input.action === "sort") {
    // The older `order` input names YouTube's own fields.
    const legacy: Record<string, SortField> = {
      title: "title",
      publishedAt: "added",
      videoOwnerChannelTitle: "channel",
    };
    const rules = input.sortBy?.length
      ? input.sortBy
      : [
          {
            field: legacy[input.order || "title"],
            direction: input.direction as SortRule["direction"],
          },
        ];
    const needsDetails = rules.some((r) =>
      ["duration", "views", "likes"].includes(r.field),
    );
    const items = needsDetails ? await detailed() : toItems(original);
    const target = sortItems(items, rules).map((x) => ({ itemId: x.id }));
    summary = arrange(input.playlistId, items, target, steps).summary;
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
    steps.push(
      send(
        "POST",
        "playlists",
        {
          snippet: { title: input.title || "Merged playlist" },
          status: { privacyStatus: "private" },
        },
        "snippet,status",
      ),
    );
    for (const videoId of videos)
      steps.push(
        send("POST", "playlistItems", {
          snippet: { playlistId: "$newPlaylist", resourceId: video(videoId) },
        }),
      );
  } else
    throw new AppError("invalid_action", "Choose sort, merge, or deduplicate.");
  if (!steps.length) return { status: "no_changes", changes: 0 };
  return propose(
    userId,
    connectionId,
    `playlist_${input.action}`,
    input,
    steps,
    snapshots,
    summary,
  );
}
