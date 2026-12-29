// The YouTube write requests that tools and playlist plans are made of. Key
// order is part of a step: idempotency digests are taken over its JSON.
import type { Step, Snapshot } from "./operations";

export const send = (
  method: "POST" | "PUT",
  path: string,
  body: Record<string, any>,
  part = "snippet",
): Step => ({ path, method, params: { part }, body });

export const remove = (path: string, id: unknown): Step => ({
  path,
  method: "DELETE",
  params: { id },
});

export const video = (videoId: string) => ({ kind: "youtube#video", videoId });

export const newPrivatePlaylist = (title: string, description?: string) =>
  send(
    "POST",
    "playlists",
    {
      snippet: { title, description },
      status: { privacyStatus: "private" },
    },
    "snippet,status",
  );

// An anchored step says which item it follows (null: it goes first), and its
// position is worked out when it is sent. Without an anchor, an insert appends.
export const insertItem = (
  playlistId: string,
  videoId: string,
  after?: string | null,
): Step => ({
  ...send("POST", "playlistItems", {
    snippet: { playlistId, resourceId: video(videoId) },
  }),
  ...(after !== undefined && { after }),
});

export const moveItem = (
  playlistId: string,
  itemId: string,
  videoId: string,
  after: string | null,
): Step => ({
  ...send("PUT", "playlistItems", {
    id: itemId,
    snippet: { playlistId, resourceId: video(videoId) },
  }),
  after,
});

// Stands for the item that the insert at this step will create.
export const stepRef = (index: number) => `$step:${index}`;

// A null result marks a step that was skipped.
export type Results = (Record<string, any> | null)[];

export function positionAfter(
  anchor: string | null,
  ids: string[],
  steps: Step[],
  results: Results,
): number {
  while (anchor?.startsWith("$step:")) {
    const index = Number(anchor.slice(6));
    const made = results[index];
    if (made) {
      anchor = made.id;
      break;
    }
    // That insert was skipped, so follow whatever it would have followed.
    const before = steps[index].after;
    if (before === undefined) return ids.length;
    anchor = before;
  }
  if (anchor === null) return 0;
  const at = ids.indexOf(anchor);
  return at < 0 ? ids.length : at + 1;
}

// Updates the expected item IDs with the outcome of one step.
export function applyStep(
  state: Snapshot[],
  steps: Step[],
  index: number,
  results: Results,
) {
  const step = steps[index],
    result = results[index];
  if (!result) return;
  if (step.path === "playlists" && step.method === "POST")
    state.push({ playlistId: result.id, ids: [] });
  if (step.path !== "playlistItems") return;
  if (step.method === "DELETE") {
    for (const playlist of state)
      playlist.ids = playlist.ids.filter((id) => id !== step.params.id);
    return;
  }
  const playlistId =
    step.body?.snippet?.playlistId === "$newPlaylist"
      ? results[0]?.id
      : step.body?.snippet?.playlistId;
  const playlist = state.find((x) => x.playlistId === playlistId);
  if (!playlist) return;
  if (step.method === "PUT")
    playlist.ids = playlist.ids.filter((id) => id !== step.body?.id);
  const position =
    step.after !== undefined
      ? positionAfter(step.after, playlist.ids, steps, results)
      : (step.body?.snippet?.position ?? playlist.ids.length);
  playlist.ids.splice(
    position,
    0,
    step.method === "PUT" ? step.body!.id : result.id,
  );
}
