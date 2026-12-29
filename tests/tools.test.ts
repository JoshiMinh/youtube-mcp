// Pins what every tool accepts and what it asks YouTube and the job system to
// do, so a change to the tool code cannot quietly change behaviour.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { z } from "zod";
import { tools, executeTool } from "../src/server/tools";
import { compact } from "../src/server/tools/define";

const state = vi.hoisted(() => ({
  calls: [] as string[],
  privacy: "private",
}));
// JSON keeps key order, which the idempotency digest depends on.
const record = vi.hoisted(
  () =>
    (name: string, result: unknown = {}) =>
    async (...args: unknown[]) => {
      state.calls.push(`${name} ${JSON.stringify(args)}`);
      return result;
    },
);
vi.mock("../src/server/youtube", () => ({
  youtube: async (
    user: string,
    connection: string,
    path: string,
    params: object,
    method = "GET",
    body?: unknown,
    analytics = false,
  ) =>
    record("youtube")(user, connection, path, params, method, body, analytics),
  playlistItems: record("playlistItems", [
    {
      id: "item1",
      snippet: { title: "=Alpha", videoOwnerChannelId: "ch" },
      contentDetails: { videoId: "v" },
    },
  ]),
}));
vi.mock("../src/server/playlists/plans", () => ({
  planEdit: record("planEdit"),
  planTransfer: record("planTransfer"),
  planRestore: record("planRestore"),
}));
vi.mock("../src/server/playlists/backups", () => ({
  createBackup: record("createBackup"),
  listBackups: record("listBackups", []),
  getBackup: record("getBackup", {
    backupId: "b",
    connectionId: "hidden",
    description: "hidden",
    items: [{ videoId: "v", title: "T" }],
  }),
}));
vi.mock("../src/server/operations", () => ({
  propose: record("propose"),
  directWrite: record("directWrite"),
  planPlaylist: record("planPlaylist"),
  operation: record("operation", { id: "op", expires_at: "later" }),
  ownedPlaylist: async (...args: unknown[]) => {
    await record("ownedPlaylist")(...args);
    return { status: { privacyStatus: state.privacy } };
  },
  snapshot: async (user: string, connection: string, playlistId: string) => {
    await record("snapshot")(user, connection, playlistId);
    return { playlistId, ids: ["item1", "item2"] };
  },
}));
vi.mock("../src/server/jobs", () => ({
  start: record("start"),
  job: record("job"),
  resume: record("resume"),
  cancel: record("cancel"),
}));
vi.mock("../src/server/store", () => ({
  listOwned: record("listOwned", [{ id: "c", title: "T", secret: "no" }]),
  getOwned: record("getOwned", { id: "c", scopes: [], secret: "no" }),
}));
vi.mock("../src/server/quota", () => ({ usage: record("usage", []) }));

const uuid = "11111111-1111-4111-8111-111111111111";
const identity = {
  userId: "user",
  scopes: ["youtube:read", "youtube:write", "analytics:read", "jobs:manage"],
};
const change = { connectionId: uuid, requestId: uuid };
const playlist = { ...change, playlistId: "list" };
const cases: [string, object][] = [
  ["search", { query: "cats" }],
  ["get_videos", { connectionId: uuid, ids: ["a", "b"] }],
  ["get_channels", { connectionId: uuid, ids: ["a"] }],
  ["list_playlists", { connectionId: uuid }],
  ["list_playlists", { connectionId: uuid, ids: ["a"], pageToken: "next" }],
  ["get_playlist_items", { connectionId: uuid, playlistId: "list" }],
  ["list_subscriptions", { connectionId: uuid, maxResults: 3 }],
  ["list_liked_videos", { connectionId: uuid }],
  ["get_video_ratings", { connectionId: uuid, ids: ["a", "b"] }],
  ["list_comment_threads", { connectionId: uuid, videoId: "v" }],
  ["list_comment_replies", { connectionId: uuid, parentId: "p" }],
  [
    "get_creator_analytics",
    { connectionId: uuid, startDate: "2026-01-01", endDate: "2026-01-02" },
  ],
  [
    "get_creator_analytics",
    { connectionId: uuid, startDate: "2026-01-02", endDate: "2026-01-01" },
  ],
  ["get_connection_status", {}],
  ["get_permissions", { connectionId: uuid }],
  ["get_usage", {}],
  ["create_playlist", { ...change, title: "New" }],
  ["create_playlist", { ...change, title: "New", visibility: "public" }],
  [
    "update_playlist",
    { ...playlist, title: "T", description: "D", visibility: "private" },
  ],
  ["delete_playlist", playlist],
  ["add_playlist_items", { ...playlist, videoIds: ["a"] }],
  ["add_playlist_items", { ...playlist, videoIds: ["a", "b"] }],
  ["remove_playlist_items", { ...playlist, itemIds: ["item1"] }],
  ["remove_playlist_items", { ...playlist, itemIds: ["other"] }],
  ["set_subscription", { ...change, subscribe: true, channelId: "ch" }],
  ["set_subscription", { ...change, subscribe: false, subscriptionId: "s" }],
  ["set_subscription", { ...change, subscribe: true }],
  ["set_video_rating", { ...change, videoId: "v", rating: "like" }],
  ["set_video_rating", { ...change, videoId: "v", rating: "none" }],
  ["create_comment", { ...change, videoId: "v", text: "hi" }],
  ["create_comment", { ...change, parentId: "p", text: "hi" }],
  ["create_comment", { ...change, text: "hi" }],
  ["update_comment", { ...change, commentId: "c", text: "new" }],
  ["delete_comment", { ...change, commentId: "c" }],
  [
    "plan_playlist_changes",
    { connectionId: uuid, playlistId: "list", action: "sort" },
  ],
  ["get_operation", { operationId: uuid }],
  ["start_operation", { operationId: uuid }],
  ["get_job", { jobId: uuid }],
  ["resume_job", { jobId: uuid }],
  ["cancel_job", { jobId: uuid }],
  ["resume_job", { jobId: uuid, skipFailed: true }],
  ["set_video_rating", { ...change, videoIds: ["a", "b"], rating: "like" }],
  ["set_video_rating", { ...change, rating: "like" }],
  ["analyze_playlists", { connectionId: uuid, playlistIds: ["a", "b"] }],
  ["export_playlist", { connectionId: uuid, playlistId: "list" }],
  [
    "export_playlist",
    { connectionId: uuid, playlistId: "list", format: "csv" },
  ],
  ["edit_playlist", { ...playlist, order: ["item1"] }],
  [
    "transfer_playlist_items",
    { ...change, sourcePlaylistIds: ["a"], newTitle: "N", mode: "copy" },
  ],
  ["backup_playlist", { connectionId: uuid, playlistId: "list" }],
  ["list_playlist_backups", {}],
  ["list_playlist_backups", { backupId: "b" }],
  ["restore_playlist", { ...change, backupId: "b" }],
  ["get_music_metadata", { connectionId: uuid, videoIds: ["a"] }],
  ["get_music_metadata", { connectionId: uuid, liked: true }],
  ["get_music_metadata", { connectionId: uuid }],
  ["find_music_versions", { connectionId: uuid, videoIds: ["a"] }],
];

async function run(name: string, args: object) {
  state.calls = [];
  try {
    const result = await executeTool(`youtube_${name}`, args, identity);
    return { calls: state.calls, result };
  } catch (error) {
    return { calls: state.calls, error: (error as Error).message };
  }
}

describe("tool behaviour", () => {
  beforeEach(() => {
    state.privacy = "private";
  });
  it("keeps every tool's contract", () => {
    expect(
      tools.map(
        ({ name, title, description, scope, write, destructive, input }) => ({
          name,
          title,
          description,
          scope,
          write,
          destructive,
          input: JSON.stringify(z.toJSONSchema(input, { io: "input" })),
        }),
      ),
    ).toMatchSnapshot();
  });
  it("covers every tool", () => {
    expect(new Set(cases.map(([name]) => `youtube_${name}`))).toEqual(
      new Set(tools.map((tool) => tool.name)),
    );
  });
  it.each(cases)("%s makes the same calls", async (name, args) => {
    expect(await run(name, args)).toMatchSnapshot();
  });
  it("asks for approval when the playlist is not private", async () => {
    state.privacy = "public";
    expect(
      await run("add_playlist_items", { ...playlist, videoIds: ["a"] }),
    ).toMatchSnapshot();
  });
  it("drops YouTube's padding from answers", () => {
    const thumbnails = { default: { url: "d" }, medium: { url: "m" } };
    const snippet = { title: "T", localized: { title: "T" }, thumbnails };
    expect(compact({ etag: "x", items: [{ etag: "y", snippet }] })).toEqual({
      items: [
        { snippet: { title: "T", thumbnails: { medium: { url: "m" } } } },
      ],
    });
  });
});
