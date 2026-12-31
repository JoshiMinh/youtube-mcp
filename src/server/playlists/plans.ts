// Builds resumable changes for playlist edits and transfers.
import { propose, ownedPlaylist, type Step } from "../operations";
import { newPrivatePlaylist, remove } from "../steps";
import { AppError } from "../errors";
import {
  arrange,
  applyOperations,
  reorder,
  followOrder,
  type Entry,
  type Item,
  type Operation,
} from "./arrange";
import { loadItems, loadVideos } from "./items";
import { describeSong, type Song } from "../music";

const formats: Record<Song["format"], string> = {
  official_audio: "audio",
  official_video: "music video",
  lyric_video: "lyric video",
  visualizer: "visualizer",
  performance_video: "performance video",
  unknown: "unlabelled video",
};
const kind = (song: Song) =>
  song.official === "yes"
    ? `official ${formats[song.format]}`
    : formats[song.format];
const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
// What a replacement changes, for the owner to judge in the preview.
function difference(before: Song, after: Song) {
  const notes = [];
  if (before.format !== "unknown" || after.format !== "unknown")
    notes.push(`${kind(before)} → ${kind(after)}`);
  if (before.durationSeconds && after.durationSeconds)
    notes.push(
      `length ${clock(before.durationSeconds)} → ${clock(after.durationSeconds)}`,
    );
  return notes.join(", ");
}

const nothing = { status: "no_changes", changes: 0 };
const snapshot = (playlistId: string, items: Item[]) => ({
  playlistId,
  ids: items.map((x) => x.id),
});

export async function planEdit(
  userId: string,
  connectionId: string,
  input: {
    requestId: string;
    playlistId: string;
    operations?: Operation[];
    order?: string[];
    newTitle?: string;
  },
) {
  const { playlistId, operations, order, newTitle } = input;
  if (!operations === !order)
    throw new AppError("invalid_edit", "Supply either operations or order.");
  // Writing to a new playlist leaves this one alone, so it need not be yours.
  if (!newTitle) await ownedPlaylist(userId, connectionId, playlistId);
  const items = await loadItems(userId, connectionId, playlistId);
  const target = operations
    ? applyOperations(items, operations)
    : reorder(items, order!);
  const added = target.flatMap((e) => ("videoId" in e ? [e] : []));
  const replaced = new Map(items.map((x) => [x.id, x.videoId]));
  const videos = await loadVideos(
    userId,
    connectionId,
    added.flatMap((e) => [
      e.videoId,
      ...(e.replaces ? [replaced.get(e.replaces)!] : []),
    ]),
    "snippet,contentDetails",
  );
  const missing = added.filter((e) => !videos.has(e.videoId));
  if (missing.length)
    throw new AppError(
      "unavailable_video",
      `These videos are unavailable: ${missing
        .slice(0, 20)
        .map((e) => e.videoId)
        .join(", ")}`,
    );
  for (const entry of added) {
    const video = videos.get(entry.videoId)!;
    entry.title = video.snippet?.title;
    const old = entry.replaces && videos.get(replaced.get(entry.replaces)!);
    if (old) entry.note = difference(describeSong(old), describeSong(video));
  }
  if (newTitle)
    return planCopy(userId, connectionId, input, newTitle, items, target);
  const { steps, summary } = arrange(playlistId, items, target);
  if (!steps.length) return nothing;
  return propose(
    userId,
    connectionId,
    "edit_playlist",
    input,
    steps,
    [snapshot(playlistId, items)],
    summary,
  );
}

// The edited list, written to a new private playlist.
async function planCopy(
  userId: string,
  connectionId: string,
  input: object,
  title: string,
  items: Item[],
  target: Entry[],
) {
  const byId = new Map(items.map((x) => [x.id, x]));
  const left: string[] = [];
  const entries = target.flatMap((entry): Entry[] => {
    if ("videoId" in entry) return [entry];
    const item = byId.get(entry.itemId)!;
    if (item.unavailable) {
      left.push(`Leave out unavailable video ${item.videoId || item.id}`);
      return [];
    }
    return [{ videoId: item.videoId, title: item.title }];
  });
  const steps: Step[] = [newPrivatePlaylist(title)];
  arrange("$newPlaylist", [], entries, steps);
  const changes = target.flatMap((entry, at) => {
    if (!("videoId" in entry) || !entry.replaces) return [];
    const old = byId.get(entry.replaces)!;
    const note = entry.note ? ` (${entry.note})` : "";
    return [
      `Use “${entry.title}” instead of “${old.title}” at ${at + 1}${note}`,
    ];
  });
  return propose(
    userId,
    connectionId,
    "edit_playlist",
    input,
    steps,
    [],
    [
      `Create private playlist “${title}” with ${entries.length} videos; the original is not changed`,
      ...changes,
      ...left,
    ],
  );
}

export async function planTransfer(
  userId: string,
  connectionId: string,
  input: {
    requestId: string;
    sourcePlaylistIds: string[];
    targetPlaylistId?: string;
    newTitle?: string;
    mode: "copy" | "move" | "add_missing" | "mirror" | "match_order";
    itemIds?: string[];
    skipExisting: boolean;
  },
) {
  const { targetPlaylistId, newTitle, mode } = input;
  const sources = [...new Set(input.sourcePlaylistIds)];
  if (!targetPlaylistId === !newTitle)
    throw new AppError(
      "invalid_target",
      "Supply either targetPlaylistId or newTitle.",
    );
  if (mode === "match_order" && !targetPlaylistId)
    throw new AppError(
      "invalid_target",
      "match_order reorders an existing playlist: supply targetPlaylistId.",
    );
  if (targetPlaylistId && sources.includes(targetPlaylistId))
    throw new AppError(
      "invalid_target",
      "The target cannot also be a source. Use youtube_edit_playlist instead.",
    );
  if (targetPlaylistId)
    await ownedPlaylist(userId, connectionId, targetPlaylistId);
  // Moving removes items, so the sources must be yours too.
  if (mode === "move")
    for (const id of sources) await ownedPlaylist(userId, connectionId, id);
  const loaded: { playlistId: string; items: Item[] }[] = [];
  for (const playlistId of sources)
    loaded.push({
      playlistId,
      items: await loadItems(userId, connectionId, playlistId),
    });
  let selected = loaded.flatMap((x) => x.items);
  if (input.itemIds) {
    const wanted = new Set(input.itemIds);
    selected = selected.filter((x) => wanted.has(x.id));
    if (selected.length !== wanted.size)
      throw new AppError(
        "wrong_playlist",
        "Each item must belong to a source playlist.",
      );
  }
  const unavailable = selected.filter((x) => x.unavailable);
  const available = selected.filter((x) => !x.unavailable);
  const current = targetPlaylistId
    ? await loadItems(userId, connectionId, targetPlaylistId)
    : [];
  const steps: Step[] = [];
  if (newTitle) steps.push(newPrivatePlaylist(newTitle));
  const playlistId = targetPlaylistId ?? "$newPlaylist";

  let target: Entry[];
  // For a move: the entry that must be added before a source item is removed.
  const depends = new Map<string, Entry | null>();
  if (mode === "match_order") {
    target = followOrder(current, available);
  } else if (mode === "mirror") {
    const have = new Map<string, string[]>();
    for (const item of current)
      have.set(item.videoId, [...(have.get(item.videoId) || []), item.id]);
    target = available.map((item) => {
      const itemId = have.get(item.videoId)?.shift();
      return itemId ? { itemId } : { videoId: item.videoId, title: item.title };
    });
  } else {
    target = current.map((item) => ({ itemId: item.id }));
    const skip = input.skipExisting || mode === "add_missing";
    const seen = new Map<string, Entry | null>(
      current.map((x) => [x.videoId, null]),
    );
    for (const item of available) {
      if (skip && seen.has(item.videoId)) {
        depends.set(item.id, seen.get(item.videoId)!);
        continue;
      }
      const entry: Entry = { videoId: item.videoId, title: item.title };
      target.push(entry);
      seen.set(item.videoId, entry);
      depends.set(item.id, entry);
    }
  }
  const { summary, added } = arrange(playlistId, current, target, steps);
  if (mode === "move")
    for (const item of available) {
      const entry = depends.get(item.id);
      const needed = entry ? added.get(entry) : undefined;
      const step = remove("playlistItems", item.id);
      steps.push(needed === undefined ? step : { ...step, requires: needed });
      summary.push(`Remove “${item.title}” from its source playlist`);
    }
  if (steps.length === (newTitle ? 1 : 0)) return nothing;
  if (newTitle) summary.unshift(`Create private playlist “${newTitle}”`);
  if (mode !== "match_order")
    for (const item of unavailable)
      summary.push(`Leave out unavailable video ${item.videoId || item.id}`);
  const snapshots = targetPlaylistId
    ? [snapshot(targetPlaylistId, current)]
    : [];
  if (mode === "move")
    snapshots.push(...loaded.map((x) => snapshot(x.playlistId, x.items)));
  const proposal = await propose(
    userId,
    connectionId,
    "transfer_playlist_items",
    input,
    steps,
    snapshots,
    summary,
  );
  return { ...proposal, leftOutUnavailable: unavailable.length };
}
