// Tools that change YouTube.
import { z } from "zod";
import { AppError } from "../errors";
import { planPlaylist } from "../operations";
import { send, remove, video } from "../steps";
import { id, connected, request, change, tool } from "./define";

const title = z.string().min(1).max(150);
const description = z.string().max(5000);
const visibility = z.enum(["private", "unlisted", "public"]);
const text = z.string().min(1).max(10000);
const itemIds = z.array(id).min(1).max(100);

export const writeTools = [
  change("create_playlist", {
    title: "Create playlist",
    description: "Use this when explicitly asked to create a playlist.",
    input: {
      title,
      description: description.default(""),
      visibility: visibility.default("private"),
    },
    plan: (a) => ({
      steps: [
        send(
          "POST",
          "playlists",
          {
            snippet: { title: a.title, description: a.description },
            status: { privacyStatus: a.visibility },
          },
          "snippet,status",
        ),
      ],
    }),
  }),
  change("update_playlist", {
    title: "Update playlist",
    description:
      "Use this to change a playlist’s title, description, or visibility.",
    input: { playlistId: id, title, description, visibility },
    plan: (a) => ({
      steps: [
        send(
          "PUT",
          "playlists",
          {
            id: a.playlistId,
            snippet: { title: a.title, description: a.description },
            status: { privacyStatus: a.visibility },
          },
          "snippet,status",
        ),
      ],

      playlistId: a.playlistId,
    }),
  }),
  change("delete_playlist", {
    title: "Delete playlist",
    description: "Use this when explicitly asked to delete a playlist.",
    destructive: true,
    input: { playlistId: id },
    plan: (a) => ({
      steps: [remove("playlists", a.playlistId)],

      playlistId: a.playlistId,
    }),
  }),
  change("add_playlist_items", {
    title: "Add playlist videos",
    description:
      "Use this when explicitly asked to add videos at the end of a playlist. To choose positions, use youtube_edit_playlist.",
    input: { playlistId: id, videoIds: itemIds },
    plan: (a) => ({
      steps: a.videoIds.map((videoId) =>
        send("POST", "playlistItems", {
          snippet: { playlistId: a.playlistId, resourceId: video(videoId) },
        }),
      ),

      playlistId: a.playlistId,
    }),
  }),
  change("remove_playlist_items", {
    hidden: true,
    title: "Remove playlist videos",
    description:
      "Use this to remove playlist item IDs. Item IDs are distinct from video IDs.",
    destructive: true,
    input: { playlistId: id, itemIds },
    plan: (a) => ({
      steps: a.itemIds.map((item) => remove("playlistItems", item)),

      playlistId: a.playlistId,
      check: (current) => {
        const present = new Set(current.ids);
        if (a.itemIds.some((item) => !present.has(item)))
          throw new AppError(
            "wrong_playlist",
            "Each item must belong to the specified playlist.",
          );
      },
    }),
  }),
  change("set_subscription", {
    title: "Manage a subscription",
    description:
      "Use this for an explicitly requested subscription. Unsubscribing requires the subscription ID.",
    destructive: true,
    input: {
      subscribe: z.boolean(),
      channelId: id.optional(),
      subscriptionId: id.optional(),
    },
    plan: (a) => {
      if (a.subscribe ? !a.channelId : !a.subscriptionId)
        throw new AppError(
          "missing_id",
          "Supply channelId to subscribe or subscriptionId to unsubscribe.",
        );
      return {
        steps: [
          a.subscribe
            ? send("POST", "subscriptions", {
                snippet: {
                  resourceId: {
                    kind: "youtube#channel",
                    channelId: a.channelId,
                  },
                },
              })
            : remove("subscriptions", a.subscriptionId),
        ],
      };
    },
  }),
  change("set_video_rating", {
    title: "Like or remove a like",
    description:
      "Use this for an explicitly requested like. Give videoId, or videoIds to rate many.",
    destructive: true,
    input: {
      videoId: id.optional(),
      videoIds: z.array(id).min(1).max(500).optional(),
      rating: z.enum(["like", "none"]),
    },
    plan: (a) => {
      if (!a.videoId === !a.videoIds)
        throw new AppError("missing_id", "Supply either videoId or videoIds.");
      return {
        steps: [...new Set(a.videoIds ?? [a.videoId!])].map((videoId) => ({
          path: "videos/rate",
          method: "POST",
          params: { id: videoId, rating: a.rating },
        })),
      };
    },
  }),
  change("create_comment", {
    title: "Publish a comment",
    description:
      "Use this when explicitly asked to publish the supplied comment or reply.",
    input: { videoId: id.optional(), parentId: id.optional(), text },
    plan: (a) => {
      if (!a.parentId && !a.videoId)
        throw new AppError("missing_id", "Supply videoId or parentId.");
      return {
        steps: [
          a.parentId
            ? send("POST", "comments", {
                snippet: { parentId: a.parentId, textOriginal: a.text },
              })
            : send("POST", "commentThreads", {
                snippet: {
                  videoId: a.videoId,
                  topLevelComment: { snippet: { textOriginal: a.text } },
                },
              }),
        ],
      };
    },
  }),
  change("update_comment", {
    title: "Edit your comment",
    description: "Use this to edit a comment owned by the channel.",
    input: { commentId: id, text },
    plan: (a) => ({
      steps: [
        send("PUT", "comments", {
          id: a.commentId,
          snippet: { textOriginal: a.text },
        }),
      ],
    }),
  }),
  change("delete_comment", {
    title: "Delete your comment",
    description:
      "Use this when explicitly asked to delete a comment owned by the channel.",
    destructive: true,
    input: { commentId: id },
    plan: (a) => ({
      steps: [remove("comments", a.commentId)],
    }),
  }),
  tool("plan_playlist_changes", {
    title: "Organize playlists",
    description:
      "Use this for deterministic sorting (by one or several fields), removing duplicate or unavailable videos, or merging into a new private playlist. Sources are preserved when merging. Supply a requestId so an interrupted request can be resumed.",
    scope: "youtube:write",
    destructive: true,
    input: {
      ...connected,
      playlistId: id,
      action: z.enum(["sort", "deduplicate", "merge", "remove_unavailable"]),
      sourcePlaylistIds: z.array(id).max(10).optional(),
      order: z
        .enum(["title", "publishedAt", "videoOwnerChannelTitle"])
        .default("title"),
      direction: z.enum(["ascending", "descending"]).default("ascending"),
      title: title.optional(),
      sortBy: z
        .array(
          z.object({
            field: z.enum([
              "title",
              "channel",
              "added",
              "published",
              "duration",
              "views",
              "likes",
            ]),
            direction: z.enum(["ascending", "descending"]).optional(),
          }),
        )
        .min(1)
        .max(3)
        .optional()
        .describe("For sort: later fields break ties. Replaces order."),
      match: z
        .enum(["video", "song"])
        .optional()
        .describe(
          "For deduplicate: song also removes other uploads of a song.",
        ),
      requestId: request.requestId.optional(),
    },
    run: ({ userId }, a) => planPlaylist(userId, a.connectionId, a),
  }),
];
