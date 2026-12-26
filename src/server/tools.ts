import { z } from "zod";
import { type Identity, requireScope } from "./auth";
import { owned } from "./db";
import { youtube } from "./youtube";
import { usage } from "./quota";
import {
  directWrite,
  propose,
  planPlaylist,
  operation,
  ownedPlaylist,
  snapshot,
  type Step,
} from "./operations";
import { start, job, resume, cancel } from "./jobs";
import { AppError } from "./errors";

const id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/);
const connectionId = z
  .uuid()
  .describe("An active owned connection from youtube_get_connection_status.");
const page = {
  pageToken: z.string().max(1024).optional(),
  maxResults: z.number().int().min(1).max(50).default(25),
};
const connected = { connectionId };
const write = {
  connectionId,
  requestId: z
    .uuid()
    .describe(
      "A unique idempotency key. Reuse it only when retrying identical parameters.",
    ),
};
type Tool = {
  name: string;
  title: string;
  description: string;
  scope: string;
  input: z.ZodObject<any>;
  write: boolean;
  destructive: boolean;
  run: (i: Identity, a: any) => Promise<unknown>;
};
export const tools: Tool[] = [];
function add(
  name: string,
  title: string,
  description: string,
  input: z.ZodObject<any>,
  run: Tool["run"],
  scope = "youtube:read",
  writes = false,
  destructive = false,
) {
  tools.push({
    name: `youtube_${name}`,
    title,
    description,
    input,
    run,
    scope,
    write: writes,
    destructive,
  });
}
const read =
  (
    path: string,
    params: (a: any) => Record<string, unknown>,
    analytics = false,
  ): Tool["run"] =>
  (i, a) =>
    youtube(
      i.userId,
      a.connectionId,
      path,
      params(a),
      "GET",
      undefined,
      analytics,
    );
add(
  "search",
  "Search YouTube",
  "Use this to search official YouTube videos, channels, or playlists. Each page consumes the search allowance.",
  z.object({
    connectionId: connectionId.optional(),
    query: z.string().min(1).max(200),
    type: z.enum(["video", "channel", "playlist"]).default("video"),
    order: z
      .enum(["relevance", "date", "rating", "title", "viewCount"])
      .default("relevance"),
    ...page,
  }),
  read("search", (a) => ({
    part: "snippet",
    q: a.query,
    type: a.type,
    order: a.order,
    ...pageParams(a),
  })),
);
add(
  "get_videos",
  "Video metadata",
  "Use this for metadata for up to 50 video IDs. Private and unavailable videos may be omitted.",
  z.object({ ...connected, ids: z.array(id).min(1).max(50) }),
  read("videos", (a) => ({
    part: "snippet,contentDetails,statistics,status",
    id: a.ids.join(","),
  })),
);
add(
  "get_channels",
  "Channel statistics",
  "Use this for public channel metadata and official statistics. Private analytics use a separate tool.",
  z.object({ ...connected, ids: z.array(id).min(1).max(50) }),
  read("channels", (a) => ({
    part: "snippet,statistics,contentDetails",
    id: a.ids.join(","),
  })),
);
add(
  "list_playlists",
  "List playlists",
  "Use this for the selected channel’s playlists or explicitly supplied accessible playlist IDs.",
  z.object({ ...connected, ids: z.array(id).max(50).optional(), ...page }),
  read("playlists", (a) => ({
    part: "snippet,contentDetails,status",
    ...(a.ids?.length ? { id: a.ids.join(",") } : { mine: true }),
    ...pageParams(a),
  })),
);
add(
  "get_playlist_items",
  "Playlist items",
  "Use this to read playlist items in their current order. Watch Later and Watch History are unsupported.",
  z.object({ ...connected, playlistId: id, ...page }),
  read("playlistItems", (a) => ({
    part: "snippet,contentDetails,status",
    playlistId: a.playlistId,
    ...pageParams(a),
  })),
);
add(
  "list_subscriptions",
  "Your subscriptions",
  "Use this to list subscriptions for the selected Google channel.",
  z.object({ ...connected, ...page }),
  read("subscriptions", (a) => ({
    part: "snippet,contentDetails",
    mine: true,
    ...pageParams(a),
  })),
);
add(
  "list_liked_videos",
  "Liked videos",
  "Use this to list videos liked by the authorized channel.",
  z.object({ ...connected, ...page }),
  read("videos", (a) => ({
    part: "snippet,contentDetails,statistics",
    myRating: "like",
    ...pageParams(a),
  })),
);
add(
  "get_video_ratings",
  "Your video ratings",
  "Use this to check the authorized channel’s rating for specified videos.",
  z.object({ ...connected, ids: z.array(id).min(1).max(50) }),
  read("videos/getRating", (a) => ({ id: a.ids.join(",") })),
);
add(
  "list_comment_threads",
  "Comment threads",
  "Use this to read a video’s top-level comments. Comments may be disabled or unavailable.",
  z.object({ ...connected, videoId: id, ...page }),
  read("commentThreads", (a) => ({
    part: "snippet",
    videoId: a.videoId,
    textFormat: "plainText",
    ...pageParams(a),
  })),
);
add(
  "list_comment_replies",
  "Comment replies",
  "Use this to paginate the replies to a top-level comment.",
  z.object({ ...connected, parentId: id, ...page }),
  read("comments", (a) => ({
    part: "snippet",
    parentId: a.parentId,
    textFormat: "plainText",
    ...pageParams(a),
  })),
);
add(
  "get_creator_analytics",
  "Creator analytics",
  "Use this for supported daily reports for the authorized channel only. No revenue or arbitrary-channel private analytics.",
  z.object({
    ...connected,
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    report: z.enum(["views", "watch_time", "subscribers"]).default("views"),
  }),
  async (i, a) => {
    if (a.startDate > a.endDate)
      throw new AppError(
        "invalid_dates",
        "startDate must be on or before endDate.",
      );
    return youtube(
      i.userId,
      a.connectionId,
      "reports",
      {
        ids: "channel==MINE",
        startDate: a.startDate,
        endDate: a.endDate,
        dimensions: "day",
        metrics: {
          views: "views",
          watch_time: "estimatedMinutesWatched,averageViewDuration",
          subscribers: "subscribersGained,subscribersLost",
        }[a.report as string],
        sort: "day",
      },
      "GET",
      undefined,
      true,
    );
  },
  "analytics:read",
);
add(
  "get_connection_status",
  "Connected accounts",
  "Use this first to find your owned channel connections and their enabled permissions.",
  z.object({}),
  async (i) =>
    (
      await owned(i.userId, (c) =>
        c.query(
          "SELECT id,channel_id,title,status,permissions FROM google_connections WHERE user_id=$1 ORDER BY title",
          [i.userId],
        ),
      )
    ).rows,
);
add(
  "get_permissions",
  "Connection permissions",
  "Use this to inspect the app permissions and Google scopes for an owned connection.",
  z.object(connected),
  async (i, a) =>
    (
      await owned(i.userId, (c) =>
        c.query(
          "SELECT id,permissions,scopes,status FROM google_connections WHERE id=$1 AND user_id=$2",
          [a.connectionId, i.userId],
        ),
      )
    ).rows,
);
add(
  "get_usage",
  "API usage",
  "Use this to see this service’s estimated daily quota usage. The reset uses Pacific Time.",
  z.object({}),
  (i) => usage(i.userId),
);

async function mutate(
  i: Identity,
  a: any,
  kind: string,
  steps: Step[],
  sensitive: boolean,
  playlistId?: string,
) {
  let snapshots = [] as Awaited<ReturnType<typeof snapshot>>[];
  if (playlistId) {
    const playlist = await ownedPlaylist(i.userId, a.connectionId, playlistId);
    sensitive ||= playlist.status.privacyStatus !== "private";
    if (sensitive)
      snapshots = [await snapshot(i.userId, a.connectionId, playlistId)];
  }
  return sensitive
    ? propose(i.userId, a.connectionId, kind, a, steps, snapshots)
    : directWrite(i.userId, a.connectionId, a.requestId, steps[0]);
}
add(
  "create_playlist",
  "Create playlist",
  "Use this when explicitly asked to create a playlist. Public/unlisted playlists require dashboard approval.",
  z.object({
    ...write,
    title: z.string().min(1).max(150),
    description: z.string().max(5000).default(""),
    visibility: z.enum(["private", "unlisted", "public"]).default("private"),
  }),
  async (i, a) =>
    mutate(
      i,
      a,
      "create_playlist",
      [
        {
          path: "playlists",
          method: "POST",
          params: { part: "snippet,status" },
          body: {
            snippet: { title: a.title, description: a.description },
            status: { privacyStatus: a.visibility },
          },
        },
      ],
      a.visibility !== "private",
    ),
  "youtube:write",
  true,
);
add(
  "update_playlist",
  "Update playlist",
  "Use this to preview changes to title, description, or visibility. Dashboard approval is always required.",
  z.object({
    ...write,
    playlistId: id,
    title: z.string().min(1).max(150),
    description: z.string().max(5000),
    visibility: z.enum(["private", "unlisted", "public"]),
  }),
  async (i, a) =>
    mutate(
      i,
      a,
      "update_playlist",
      [
        {
          path: "playlists",
          method: "PUT",
          params: { part: "snippet,status" },
          body: {
            id: a.playlistId,
            snippet: { title: a.title, description: a.description },
            status: { privacyStatus: a.visibility },
          },
        },
      ],
      true,
      a.playlistId,
    ),
  "youtube:write",
  true,
);
add(
  "delete_playlist",
  "Delete playlist",
  "Use this to prepare a destructive playlist deletion. Never executes before the owner approves in the dashboard.",
  z.object({ ...write, playlistId: id }),
  async (i, a) =>
    mutate(
      i,
      a,
      "delete_playlist",
      [{ path: "playlists", method: "DELETE", params: { id: a.playlistId } }],
      true,
      a.playlistId,
    ),
  "youtube:write",
  true,
  true,
);
add(
  "add_playlist_items",
  "Add playlist videos",
  "Use this when explicitly asked to add videos. Multiple additions or changes to a public/unlisted playlist require approval.",
  z.object({ ...write, playlistId: id, videoIds: z.array(id).min(1).max(100) }),
  async (i, a) =>
    mutate(
      i,
      a,
      "add_playlist_items",
      a.videoIds.map((videoId: string) => ({
        path: "playlistItems",
        method: "POST",
        params: { part: "snippet" },
        body: {
          snippet: {
            playlistId: a.playlistId,
            resourceId: { kind: "youtube#video", videoId },
          },
        },
      })),
      a.videoIds.length > 1,
      a.playlistId,
    ),
  "youtube:write",
  true,
);
add(
  "remove_playlist_items",
  "Remove playlist videos",
  "Use this to propose removal of playlist item IDs. Item IDs are not video IDs. Requires dashboard approval.",
  z.object({ ...write, playlistId: id, itemIds: z.array(id).min(1).max(100) }),
  async (i, a) => {
    const current = await snapshot(i.userId, a.connectionId, a.playlistId);
    if (a.itemIds.some((item: string) => !current.ids.includes(item)))
      throw new AppError(
        "wrong_playlist",
        "Each item must belong to the specified playlist.",
      );
    return mutate(
      i,
      a,
      "remove_playlist_items",
      a.itemIds.map((item: string) => ({
        path: "playlistItems",
        method: "DELETE",
        params: { id: item },
      })),
      true,
      a.playlistId,
    );
  },
  "youtube:write",
  true,
  true,
);
add(
  "set_subscription",
  "Manage a subscription",
  "Use this for an explicitly requested subscription. Unsubscribing requires the subscription ID and dashboard approval.",
  z.object({
    ...write,
    subscribe: z.boolean(),
    channelId: id.optional(),
    subscriptionId: id.optional(),
  }),
  async (i, a) => {
    if ((a.subscribe && !a.channelId) || (!a.subscribe && !a.subscriptionId))
      throw new AppError(
        "missing_id",
        "Supply channelId to subscribe or subscriptionId to unsubscribe.",
      );
    return mutate(
      i,
      a,
      "set_subscription",
      [
        a.subscribe
          ? {
              path: "subscriptions",
              method: "POST",
              params: { part: "snippet" },
              body: {
                snippet: {
                  resourceId: {
                    kind: "youtube#channel",
                    channelId: a.channelId,
                  },
                },
              },
            }
          : {
              path: "subscriptions",
              method: "DELETE",
              params: { id: a.subscriptionId },
            },
      ],
      !a.subscribe,
    );
  },
  "youtube:write",
  true,
  true,
);
add(
  "set_video_rating",
  "Like or remove a like",
  "Use this for an explicitly requested like. Removing a rating requires dashboard approval.",
  z.object({ ...write, videoId: id, rating: z.enum(["like", "none"]) }),
  async (i, a) =>
    mutate(
      i,
      a,
      "set_video_rating",
      [
        {
          path: "videos/rate",
          method: "POST",
          params: { id: a.videoId, rating: a.rating },
        },
      ],
      a.rating === "none",
    ),
  "youtube:write",
  true,
  true,
);
add(
  "create_comment",
  "Publish a comment",
  "Use this to preview an exact comment or reply. Public text always requires dashboard approval.",
  z.object({
    ...write,
    videoId: id.optional(),
    parentId: id.optional(),
    text: z.string().min(1).max(10000),
  }),
  async (i, a) => {
    if (!a.parentId && !a.videoId)
      throw new AppError("missing_id", "Supply videoId or parentId.");
    const step: Step = a.parentId
      ? {
          path: "comments",
          method: "POST",
          params: { part: "snippet" },
          body: { snippet: { parentId: a.parentId, textOriginal: a.text } },
        }
      : {
          path: "commentThreads",
          method: "POST",
          params: { part: "snippet" },
          body: {
            snippet: {
              videoId: a.videoId,
              topLevelComment: { snippet: { textOriginal: a.text } },
            },
          },
        };
    return mutate(i, a, "create_comment", [step], true);
  },
  "youtube:write",
  true,
);
add(
  "update_comment",
  "Edit your comment",
  "Use this to preview replacement text for a comment owned by the channel. Requires dashboard approval.",
  z.object({ ...write, commentId: id, text: z.string().min(1).max(10000) }),
  async (i, a) =>
    mutate(
      i,
      a,
      "update_comment",
      [
        {
          path: "comments",
          method: "PUT",
          params: { part: "snippet" },
          body: { id: a.commentId, snippet: { textOriginal: a.text } },
        },
      ],
      true,
    ),
  "youtube:write",
  true,
);
add(
  "delete_comment",
  "Delete your comment",
  "Use this to propose deleting a comment. Ownership is checked by YouTube; dashboard approval is required.",
  z.object({ ...write, commentId: id }),
  async (i, a) =>
    mutate(
      i,
      a,
      "delete_comment",
      [{ path: "comments", method: "DELETE", params: { id: a.commentId } }],
      true,
    ),
  "youtube:write",
  true,
  true,
);
add(
  "plan_playlist_changes",
  "Organize playlists",
  "Use this to preview deterministic sorting, deduplication, or merging into a new private playlist. Sources are preserved when merging. Dashboard approval is required.",
  z.object({
    ...connected,
    playlistId: id,
    action: z.enum(["sort", "deduplicate", "merge"]),
    sourcePlaylistIds: z.array(id).max(10).optional(),
    order: z
      .enum(["title", "publishedAt", "videoOwnerChannelTitle"])
      .default("title"),
    direction: z.enum(["ascending", "descending"]).default("ascending"),
    title: z.string().min(1).max(150).optional(),
  }),
  async (i, a) => planPlaylist(i.userId, a.connectionId, a),
  "youtube:write",
  true,
  true,
);
add(
  "get_operation",
  "Operation preview",
  "Use this to inspect a pending operation and its exact changes. Approval only happens in the account dashboard.",
  z.object({ operationId: z.uuid() }),
  async (i, a) => {
    const op = await operation(i.userId, a.operationId);
    return {
      id: op.id,
      kind: op.kind,
      status: op.status,
      parameters: op.parameters,
      steps: op.steps,
      expiresAt: op.expires_at,
    };
  },
);
add(
  "start_operation",
  "Start approved changes",
  "Use this after the user approves the operation in the dashboard. Repeated calls reuse the existing job.",
  z.object({ operationId: z.uuid() }),
  (i, a) => start(i.userId, a.operationId),
  "jobs:manage",
  true,
  true,
);
add(
  "get_job",
  "Playlist job status",
  "Use this to inspect saved progress and partial results.",
  z.object({ jobId: z.uuid() }),
  (i, a) => job(i.userId, a.jobId),
);
add(
  "resume_job",
  "Resume a paused job",
  "Use this when the user requests resume. Rechecks permissions, source state, approval expiry, and quota. Uncertain writes require review.",
  z.object({ jobId: z.uuid() }),
  (i, a) => resume(i.userId, a.jobId),
  "jobs:manage",
  true,
  true,
);
add(
  "cancel_job",
  "Stop future job steps",
  "Use this when the user asks to cancel. Completed changes remain and a write already in flight may finish.",
  z.object({ jobId: z.uuid() }),
  (i, a) => cancel(i.userId, a.jobId),
  "jobs:manage",
  true,
);
function pageParams(a: any) {
  return { pageToken: a.pageToken, maxResults: a.maxResults };
}
export async function executeTool(
  name: string,
  args: unknown,
  identity: Identity,
) {
  const tool = tools.find((t) => t.name === name);
  if (!tool)
    throw new AppError("unknown_tool", "Choose a tool from the directory.");
  requireScope(identity, tool.scope);
  return tool.run(identity, tool.input.parse(args));
}
