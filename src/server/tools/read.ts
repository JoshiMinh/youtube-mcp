// Read-only tools: YouTube data, analytics, and this service's own records.
import { z } from "zod";
import { AppError } from "../errors";
import { listOwned, getOwned } from "../store";
import { usage } from "../quota";
import { youtube } from "../youtube";
import {
  id,
  connectionId,
  connected,
  page,
  paging,
  read,
  tool,
} from "./define";

const ids = z.array(id).min(1).max(50);
const metrics = {
  views: "views",
  watch_time: "estimatedMinutesWatched,averageViewDuration",
  subscribers: "subscribersGained,subscribersLost",
};

export const readTools = [
  read("search", {
    title: "Search YouTube",
    description:
      "Use this to search official YouTube videos, channels, or playlists. Each page consumes the search allowance.",
    input: {
      connectionId: connectionId.optional(),
      query: z.string().min(1).max(200),
      type: z.enum(["video", "channel", "playlist"]).default("video"),
      order: z
        .enum(["relevance", "date", "rating", "title", "viewCount"])
        .default("relevance"),
      ...page,
    },
    path: "search",
    params: (a) => ({
      part: "snippet",
      q: a.query,
      type: a.type,
      order: a.order,
      ...paging(a),
    }),
  }),
  read("get_videos", {
    title: "Video metadata",
    description:
      "Use this for metadata for up to 50 video IDs. Private and unavailable videos may be omitted.",
    input: { ...connected, ids },
    path: "videos",
    params: (a) => ({
      part: "snippet,contentDetails,statistics,status",
      id: a.ids.join(","),
    }),
  }),
  read("get_channels", {
    title: "Channel statistics",
    description:
      "Use this for public channel metadata and official statistics. Private analytics use a separate tool.",
    input: { ...connected, ids },
    path: "channels",
    params: (a) => ({
      part: "snippet,statistics,contentDetails",
      id: a.ids.join(","),
    }),
  }),
  read("list_playlists", {
    title: "List playlists",
    description:
      "Use this for the selected channel’s playlists or explicitly supplied accessible playlist IDs.",
    input: { ...connected, ids: z.array(id).max(50).optional(), ...page },
    path: "playlists",
    params: (a) => ({
      part: "snippet,contentDetails,status",
      ...(a.ids?.length ? { id: a.ids.join(",") } : { mine: true }),
      ...paging(a),
    }),
  }),
  read("get_playlist_items", {
    title: "Playlist items",
    description:
      "Use this to read one page of playlist items in their current order. To read a whole playlist, use youtube_export_playlist. Watch Later and Watch History are unsupported.",
    input: { ...connected, playlistId: id, ...page },
    path: "playlistItems",
    params: (a) => ({
      part: "snippet,contentDetails,status",
      playlistId: a.playlistId,
      ...paging(a),
    }),
  }),
  read("list_subscriptions", {
    title: "Your subscriptions",
    description:
      "Use this to list subscriptions for the selected Google channel.",
    input: { ...connected, ...page },
    path: "subscriptions",
    params: (a) => ({
      part: "snippet,contentDetails",
      mine: true,
      ...paging(a),
    }),
  }),
  read("list_liked_videos", {
    title: "Liked videos",
    description:
      "Use this to list videos liked by the authorized channel. For liked music with song details, use youtube_get_music_metadata.",
    input: { ...connected, ...page },
    path: "videos",
    params: (a) => ({
      part: "snippet,contentDetails,statistics",
      myRating: "like",
      ...paging(a),
    }),
  }),
  read("get_video_ratings", {
    title: "Your video ratings",
    description:
      "Use this to check the authorized channel’s rating for specified videos.",
    input: { ...connected, ids },
    path: "videos/getRating",
    params: (a) => ({ id: a.ids.join(",") }),
  }),
  read("list_comment_threads", {
    title: "Comment threads",
    description:
      "Use this to read a video’s top-level comments. Comments may be disabled or unavailable.",
    input: { ...connected, videoId: id, ...page },
    path: "commentThreads",
    params: (a) => ({
      part: "snippet",
      videoId: a.videoId,
      textFormat: "plainText",
      ...paging(a),
    }),
  }),
  read("list_comment_replies", {
    title: "Comment replies",
    description: "Use this to paginate the replies to a top-level comment.",
    input: { ...connected, parentId: id, ...page },
    path: "comments",
    params: (a) => ({
      part: "snippet",
      parentId: a.parentId,
      textFormat: "plainText",
      ...paging(a),
    }),
  }),
  tool("get_creator_analytics", {
    title: "Creator analytics",
    description:
      "Use this for supported daily reports for the authorized channel only. No revenue or arbitrary-channel private analytics.",
    scope: "analytics:read",
    input: {
      ...connected,
      startDate: z.iso.date(),
      endDate: z.iso.date(),
      report: z.enum(["views", "watch_time", "subscribers"]).default("views"),
    },
    run: async ({ userId }, a) => {
      if (a.startDate > a.endDate)
        throw new AppError(
          "invalid_dates",
          "startDate must be on or before endDate.",
        );
      return youtube(
        userId,
        a.connectionId,
        "reports",
        {
          ids: "channel==MINE",
          startDate: a.startDate,
          endDate: a.endDate,
          dimensions: "day",
          metrics: metrics[a.report],
          sort: "day",
        },
        "GET",
        undefined,
        true,
      );
    },
  }),
  tool("get_connection_status", {
    title: "Connected accounts",
    description:
      "Use this first to find your owned channel connections, their enabled permissions and Google scopes.",
    input: {},
    run: async ({ userId }) =>
      (await listOwned("app_connections", userId)).map(
        ({ id, channel_id, title, status, permissions, scopes }) => ({
          id,
          channel_id,
          title,
          status,
          permissions,
          scopes,
        }),
      ),
  }),
  tool("get_permissions", {
    hidden: true,
    title: "Connection permissions",
    description:
      "Use this to inspect the app permissions and Google scopes for an owned connection.",
    input: connected,
    run: async ({ userId }, a) => {
      const { id, permissions, scopes, status } = await getOwned(
        "app_connections",
        a.connectionId,
        userId,
      );
      return { id, permissions, scopes, status };
    },
  }),
  tool("get_usage", {
    title: "API usage",
    description:
      "Use this to see this service’s estimated daily quota usage. The reset uses Pacific Time.",
    input: {},
    run: ({ userId }) => usage(userId),
  }),
];
