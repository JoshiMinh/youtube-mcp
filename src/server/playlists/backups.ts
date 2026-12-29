// Copies of a playlist's contents, kept for 30 days so a change can be undone.
import { randomUUID } from "node:crypto";
import { getOwned, listOwned, ref } from "../store";
import { youtube } from "../youtube";
import { AppError } from "../errors";
import type { Step, Snapshot } from "../operations";
import { loadItems } from "./items";

export const BACKUP_DAYS = 30;

export async function createBackup(
  userId: string,
  connectionId: string,
  playlistId: string,
  reason: string,
  id: string = randomUUID(),
) {
  const playlist = (
    await youtube(userId, connectionId, "playlists", {
      id: playlistId,
      part: "snippet,status",
    })
  ).items?.[0];
  const items = await loadItems(userId, connectionId, playlistId);
  const data = {
    id,
    user_id: userId,
    connection_id: connectionId,
    playlist_id: playlistId,
    title: String(playlist?.snippet?.title || ""),
    description: String(playlist?.snippet?.description || ""),
    reason,
    count: items.length,
    items: items.map(({ videoId, title }) => ({ videoId, title })),
    created_at: new Date(),
    expires_at: new Date(Date.now() + BACKUP_DAYS * 86400000),
  };
  if (Buffer.byteLength(JSON.stringify(data)) > 900000)
    throw new AppError(
      "backup_too_large",
      "This playlist is too large to back up. Export it instead.",
    );
  await ref("app_backups", id).set(data);
  return describe(data);
}

// Everything about a backup except its videos.
const describe = (row: Record<string, any>) => ({
  backupId: row.id,
  playlistId: row.playlist_id,
  title: row.title,
  reason: row.reason,
  count: row.count,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
});

const live = (row: Record<string, any>) =>
  new Date(row.expires_at).getTime() > Date.now();

export async function listBackups(userId: string) {
  return (await listOwned("app_backups", userId))
    .filter(live)
    .sort((a, b) => Number(b.created_at) - Number(a.created_at))
    .map(describe);
}

export async function getBackup(userId: string, id: string) {
  const row = await getOwned("app_backups", id, userId);
  if (!live(row))
    throw new AppError("not_found", "This resource is unavailable.", 404);
  return {
    ...describe(row),
    connectionId: row.connection_id as string,
    description: row.description as string,
    items: row.items as { videoId: string; title: string }[],
  };
}

// Backs up every playlist a job is about to remove, move or replace items in.
export async function backupBeforeChanges(
  userId: string,
  op: Record<string, any>,
) {
  const steps = op.steps as Step[],
    snapshots = (op.snapshot || []) as Snapshot[];
  const affected = snapshots.filter(({ playlistId, ids }) =>
    steps.some((step) =>
      step.path === "playlists"
        ? step.method === "DELETE" && step.params.id === playlistId
        : step.path === "playlistItems" &&
          (step.method === "DELETE"
            ? ids.includes(String(step.params.id))
            : step.method === "PUT" &&
              step.body?.snippet?.playlistId === playlistId),
    ),
  );
  for (const { playlistId } of affected)
    await createBackup(
      userId,
      op.connection_id,
      playlistId,
      `before ${op.kind}`,
      // The same ID on a retry, so starting twice keeps one copy.
      `${op.id}_${playlistId}`,
    );
}
