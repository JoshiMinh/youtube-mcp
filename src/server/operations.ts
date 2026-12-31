import { getOwned, create, atomic, get, ref } from "./store";
import { youtube, playlistItems, connection } from "./youtube";
import { digest } from "./security";
import { AppError } from "./errors";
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
export const CHECKPOINT_MS = 48 * 60 * 60 * 1000;
export const MAX_STEPS = 2000;
export function estimate(writes: number) {
  return { estimatedMutationUnits: writes * 50 };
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
const requestKey = (userId: string, requestId: string) =>
  digest({ userId, requestId, proposal: true });

export async function unfinishedOperation(
  userId: string,
  kind: string,
  parameters: { requestId?: string },
) {
  if (!parameters.requestId) return null;
  const prior = await get(
    "app_direct_requests",
    requestKey(userId, parameters.requestId),
  );
  if (prior?.checkpoint_version !== 1) return null;
  if (prior.request_digest !== digest({ kind, parameters }))
    throw new AppError(
      "idempotency_conflict",
      "Use a new requestId for different parameters.",
      409,
    );
  return operation(userId, prior.operation_id);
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
      "A single checkpoint can hold up to 2,000 mutations. Split the update into batches.",
    );
  const requestId = (parameters as { requestId?: string } | null)?.requestId;
  const key = requestId && requestKey(userId, requestId);
  const request = key && digest({ kind, parameters });
  const data = {
    user_id: userId,
    connection_id: connectionId,
    kind,
    parameters,
    snapshot: snapshots,
    steps,
    ...(summary && { summary }),
    ...(key && { request_key: key }),
    checkpoint_version: 1,
    status: "ready",
    expires_at: new Date(Date.now() + CHECKPOINT_MS),
  };
  if (Buffer.byteLength(JSON.stringify(data)) > 800000)
    throw new AppError(
      "plan_too_large",
      "Use smaller source playlists; this update exceeds the checkpoint size limit.",
    );
  const op = await atomic(async (tx) => {
    await getOwned("app_connections", connectionId, userId, tx);
    if (key) {
      const prior = await get("app_direct_requests", key, tx);
      if (prior?.checkpoint_version === 1 && prior.request_digest !== request)
        throw new AppError(
          "idempotency_conflict",
          "Use a new requestId for different parameters.",
          409,
        );
      const made =
        prior?.checkpoint_version === 1 &&
        (await get("app_operations", prior.operation_id, tx));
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
        checkpoint_version: 1,
        expires_at: data.expires_at,
      });
    return made;
  });
  return {
    status: "ready" as const,
    operationId: op.id,
    expiresAt: data.expires_at,
    ...estimate(steps.length),
    changes: steps.length,
  };
}
export async function operation(userId: string, id: string) {
  const op = await getOwned("app_operations", id, userId);
  if (
    op.checkpoint_version !== 1 ||
    new Date(op.expires_at).getTime() <= Date.now()
  )
    throw new AppError(
      "operation_unavailable",
      "The operation does not exist or expired.",
      404,
    );
  return op;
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
        "The playlist changed. Read it again before requesting new changes.",
        409,
      );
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
    "plan_playlist_changes",
    input,
    steps,
    snapshots,
    summary,
  );
}
