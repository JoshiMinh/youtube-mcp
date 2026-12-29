// Playlist inspection, editing, transfer, backup and restore.
import { z } from "zod";
import { planEdit, planTransfer, planRestore } from "../playlists/plans";
import { compare, duplicates } from "../playlists/arrange";
import { loadItems, withDetails } from "../playlists/items";
import { createBackup, listBackups, getBackup } from "../playlists/backups";
import { ownedPlaylist } from "../operations";
import { id, connected, request, tool } from "./define";

const offset = z.number().int().min(0).default(0);
const title = z.string().min(1).max(150);
const itemIds = z.array(id).min(1).max(2000);
const videoIds = z.array(id).min(1).max(500);
const spot = {
  toIndex: z.number().int().min(0).optional().describe("0-based position."),
  beforeItemId: id.optional(),
  afterItemId: id.optional(),
};
const operation = z.discriminatedUnion("type", [
  z.object({ type: z.literal("move"), itemIds, ...spot }),
  z.object({ type: z.literal("insert"), videoIds, ...spot }),
  z.object({ type: z.literal("remove"), itemIds }),
  z.object({ type: z.literal("replace"), itemId: id, videoId: id }),
]);

// One window of a list, with where to continue.
function window<T>(list: T[], from: number, size: number) {
  return {
    total: list.length,
    entries: list.slice(from, from + size),
    ...(from + size < list.length && { nextOffset: from + size }),
  };
}

const cell = (value: unknown) => {
  let text = String(value ?? "");
  // Stop a spreadsheet from running a video title as a formula.
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const columns = [
  "position",
  "itemId",
  "videoId",
  "title",
  "channel",
  "addedAt",
  "publishedAt",
  "unavailable",
  "url",
] as const;

export const playlistTools = [
  tool("analyze_playlists", {
    title: "Analyze playlists",
    description:
      "Use this to find duplicate and unavailable videos in up to five playlists, and to compare what they hold and its order. Page long lists with offset.",
    input: {
      ...connected,
      playlistIds: z.array(id).min(1).max(5),
      match: z
        .enum(["video", "song"])
        .default("video")
        .describe(
          "song also groups different uploads that look like the same recording.",
        ),
      offset,
      limit: z.number().int().min(1).max(100).default(50),
    },
    run: async ({ userId }, a) => {
      const playlists = [];
      for (const playlistId of new Set(a.playlistIds))
        playlists.push({
          playlistId,
          items: await withDetails(
            userId,
            a.connectionId,
            await loadItems(userId, a.connectionId, playlistId),
          ),
        });
      const position = new Map(
        playlists.flatMap((p) => p.items.map((x, i) => [x.id, i] as const)),
      );
      const found = playlists.flatMap(({ playlistId, items }) =>
        duplicates(items, a.match).map((group) => ({
          playlistId,
          title: group[0].title,
          items: group.map((x) => ({
            itemId: x.id,
            videoId: x.videoId,
            position: position.get(x.id),
          })),
        })),
      );
      const unavailable = playlists.flatMap(({ playlistId, items }) =>
        items
          .filter((x) => x.unavailable)
          .map((x) => ({
            playlistId,
            itemId: x.id,
            videoId: x.videoId,
            position: position.get(x.id),
          })),
      );
      const comparison = playlists.length > 1 ? compare(playlists) : null;
      return {
        playlists: playlists.map((p) => ({
          playlistId: p.playlistId,
          items: p.items.length,
        })),
        duplicates: window(found, a.offset, a.limit),
        unavailable: window(unavailable, a.offset, a.limit),
        ...(comparison && {
          comparison: {
            sameOrder: comparison.sameOrder,
            outOfOrder: comparison.outOfOrder.map((x) => ({
              playlistId: x.playlistId,
              ...window(x.videoIds, a.offset, a.limit),
            })),
            inAll: window(comparison.inAll, a.offset, a.limit),
            onlyIn: comparison.onlyIn.map((x) => ({
              playlistId: x.playlistId,
              ...window(x.videoIds, a.offset, a.limit),
            })),
          },
        }),
      };
    },
  }),
  tool("export_playlist", {
    title: "Export playlist",
    description:
      "Use this to export a playlist’s videos as JSON or CSV. Continue with nextOffset until it is absent.",
    input: {
      ...connected,
      playlistId: id,
      format: z.enum(["json", "csv"]).default("json"),
      offset,
      limit: z.number().int().min(1).max(200).default(200),
    },
    run: async ({ userId }, a) => {
      const items = await loadItems(userId, a.connectionId, a.playlistId);
      const rows = items.map((x, position) => ({
        position,
        itemId: x.id,
        videoId: x.videoId,
        title: x.title,
        channel: x.channel,
        addedAt: x.addedAt,
        publishedAt: x.publishedAt,
        unavailable: x.unavailable,
        url: `https://www.youtube.com/watch?v=${x.videoId}`,
      }));
      const { entries, ...paging } = window(rows, a.offset, a.limit);
      return {
        playlistId: a.playlistId,
        format: a.format,
        ...paging,
        ...(a.format === "json"
          ? { items: entries }
          : {
              csv: [
                columns.join(","),
                ...entries.map((row) =>
                  columns.map((key) => cell(row[key])).join(","),
                ),
              ].join("\n"),
            }),
      };
    },
  }),
  tool("edit_playlist", {
    title: "Edit playlist items",
    description:
      "Use this to move, insert, replace or remove items, or to set any order. Replace keeps the position. Give operations, applied in turn, or order: the listed item IDs take those items’ places in the listed order. newTitle writes the result to a new private playlist instead. Requires dashboard approval.",
    scope: "youtube:write",
    destructive: true,
    input: {
      ...request,
      playlistId: id,
      operations: z.array(operation).min(1).max(200).optional(),
      order: itemIds.optional(),
      newTitle: title.optional().describe("Leaves this playlist unchanged."),
    },
    run: ({ userId }, a) => planEdit(userId, a.connectionId, a),
  }),
  tool("transfer_playlist_items", {
    title: "Transfer playlist videos",
    description:
      "Use this to copy or move videos between playlists, or to keep one in step with others. add_missing adds only absent videos; mirror also removes and reorders to match the sources; match_order only reorders shared videos. Requires dashboard approval.",
    scope: "youtube:write",
    destructive: true,
    input: {
      ...request,
      sourcePlaylistIds: z.array(id).min(1).max(10),
      targetPlaylistId: id.optional(),
      newTitle: title
        .optional()
        .describe("Creates a private playlist as the target."),
      mode: z.enum(["copy", "move", "add_missing", "mirror", "match_order"]),
      itemIds: itemIds
        .optional()
        .describe("Limits the transfer to these source items."),
      skipExisting: z.boolean().default(true),
    },
    run: ({ userId }, a) => planTransfer(userId, a.connectionId, a),
  }),
  tool("backup_playlist", {
    title: "Back up playlist",
    description:
      "Use this to save a copy of one of your playlists for 30 days. Jobs that remove, move or replace items also save one before they start.",
    scope: "jobs:manage",
    input: { ...connected, playlistId: id },
    run: async ({ userId }, a) => {
      await ownedPlaylist(userId, a.connectionId, a.playlistId);
      return createBackup(userId, a.connectionId, a.playlistId, "manual");
    },
  }),
  tool("list_playlist_backups", {
    title: "Playlist backups",
    description:
      "Use this to list saved playlist backups, or pass backupId to read the videos in one.",
    input: {
      backupId: id.optional(),
      offset,
      limit: z.number().int().min(1).max(200).default(100),
    },
    run: async ({ userId }, a) => {
      if (!a.backupId)
        return window(await listBackups(userId), a.offset, a.limit);
      const { items, connectionId, description, ...backup } = await getBackup(
        userId,
        a.backupId,
      );
      return { ...backup, videos: window(items, a.offset, a.limit) };
    },
  }),
  tool("restore_playlist", {
    title: "Restore playlist",
    description:
      "Use this to preview returning a playlist to a saved backup, or rebuilding it as a new one. Unavailable videos cannot be restored. Requires dashboard approval.",
    scope: "youtube:write",
    destructive: true,
    input: {
      ...request,
      backupId: id,
      playlistId: id
        .optional()
        .describe("Defaults to the playlist that was backed up."),
      newTitle: title
        .optional()
        .describe("Restores into a new private playlist instead."),
    },
    run: ({ userId }, a) => planRestore(userId, a.connectionId, a),
  }),
];
