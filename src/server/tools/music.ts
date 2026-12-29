// Song details and official versions, estimated from YouTube's own video data.
import { z } from "zod";
import { AppError } from "../errors";
import { youtube } from "../youtube";
import { loadItems, loadVideos } from "../playlists/items";
import {
  matchFinder,
  proposeConversion,
  songSummary,
  VIDEO_PARTS as parts,
} from "../playlists/matches";
import { describeSong } from "../music";
import { id, connected, tool } from "./define";

const offset = z.number().int().min(0).default(0);

function metadata(video: Record<string, any>) {
  const song = describeSong(video);
  const region = video.contentDetails?.regionRestriction;
  return {
    ...song,
    privacy: video.status?.privacyStatus,
    ...(region && { regionRestriction: region }),
  };
}

const tally = (values: string[]) =>
  values.reduce<Record<string, number>>(
    (counts, value) => ({ ...counts, [value]: (counts[value] || 0) + 1 }),
    {},
  );

// Reads every item of a playlist and classifies it.
async function scan(
  userId: string,
  connectionId: string,
  playlistId: string,
  from: number,
  size: number,
) {
  const items = await loadItems(userId, connectionId, playlistId);
  const videos = await loadVideos(
    userId,
    connectionId,
    items.map((x) => x.videoId),
    parts,
  );
  const rows = items.map((item, position) => {
    const video = videos.get(item.videoId);
    return {
      itemId: item.id,
      position,
      videoId: item.videoId,
      song: video && describeSong(video),
    };
  });
  const music = rows.flatMap((x) => (x.song?.isMusic ? [x.song] : []));
  return {
    playlistId,
    total: rows.length,
    counts: {
      music: music.length,
      notMusic: rows.filter((x) => x.song && !x.song.isMusic).length,
      unavailable: rows.filter((x) => !x.song).length,
      formats: tally(music.map((x) => x.format)),
      variants: tally(music.flatMap((x) => x.variants)),
      official: tally(music.map((x) => x.official)),
    },
    entries: rows.slice(from, from + size).map(({ song, ...row }) => ({
      ...row,
      ...(song
        ? {
            artist: song.artist,
            title: song.title,
            channel: song.channel,
            format: song.format,
            confidence: song.confidence,
            official: song.official,
            variants: song.variants,
            durationSeconds: song.durationSeconds,
            isMusic: song.isMusic,
          }
        : { unavailable: true }),
    })),
    ...(from + size < rows.length && { nextOffset: from + size }),
  };
}

export const musicTools = [
  tool("get_music_metadata", {
    title: "Music metadata",
    description:
      "Use this to classify music (official audio, music video, lyric video, live and so on) with artist, title and release details. Give playlistId to scan a whole playlist, videoIds for up to 50 videos, or liked=true for liked music videos. Values are read from YouTube titles and credits, so treat them as estimates. YouTube Music’s own library is not available.",
    input: {
      ...connected,
      videoIds: z.array(id).min(1).max(50).optional(),
      liked: z
        .boolean()
        .optional()
        .describe("Reads liked videos and keeps the music."),
      pageToken: z.string().max(1024).optional(),
      playlistId: id.optional(),
      offset,
      limit: z.number().int().min(1).max(100).default(50),
    },
    run: async ({ userId }, a) => {
      if ([a.videoIds, a.liked, a.playlistId].filter(Boolean).length !== 1)
        throw new AppError(
          "invalid_request",
          "Supply exactly one of videoIds, liked=true or playlistId.",
        );
      if (a.playlistId)
        return scan(userId, a.connectionId, a.playlistId, a.offset, a.limit);
      if (a.videoIds) {
        const found = await loadVideos(
          userId,
          a.connectionId,
          a.videoIds,
          parts,
        );
        return {
          songs: [...found.values()].map(metadata),
          unavailable: a.videoIds.filter((x) => !found.has(x)),
        };
      }
      const data = await youtube(userId, a.connectionId, "videos", {
        part: parts,
        myRating: "like",
        maxResults: 50,
        pageToken: a.pageToken,
      });
      const videos: Record<string, any>[] = data.items || [];
      const songs = videos.map(metadata).filter((x) => x.isMusic);
      return {
        songs,
        notMusic: videos.length - songs.length,
        nextPageToken: data.nextPageToken,
      };
    },
  }),
  tool("find_music_versions", {
    title: "Find song versions",
    description:
      "Use this to find official audio or video uploads of songs, with a confidence level. Give videoIds (up to five), or playlistId to plan converting a playlist: items already in the wanted format are skipped, and operations holds the high-confidence replacements for youtube_edit_playlist. Each new song uses one search from the daily allowance; results are saved for 30 days, so run it again later for the rest. Nothing is changed.",
    input: {
      ...connected,
      videoIds: z.array(id).min(1).max(5).optional(),
      playlistId: id.optional(),
      itemIds: z
        .array(id)
        .min(1)
        .max(2000)
        .optional()
        .describe("Limits a playlist conversion to these items."),
      prefer: z
        .enum(["official_audio", "official_video", "any"])
        .default("official_audio"),
      maxCandidates: z.number().int().min(1).max(10).default(5),
      offset,
      limit: z.number().int().min(1).max(100).default(50),
    },
    run: async ({ userId }, a) => {
      if (!a.videoIds === !a.playlistId)
        throw new AppError(
          "invalid_request",
          "Supply either videoIds or playlistId.",
        );
      if (a.playlistId) {
        if (a.prefer === "any")
          throw new AppError(
            "invalid_request",
            "Choose official_audio or official_video to convert a playlist.",
          );
        const { counts, proposals, stopped } = await proposeConversion(
          userId,
          a.connectionId,
          a.playlistId,
          a.prefer,
          a.itemIds,
        );
        const sure = proposals.filter((x) => x.confidence === "high");
        const end = a.offset + a.limit;
        return {
          playlistId: a.playlistId,
          prefer: a.prefer,
          counts: {
            ...counts,
            high: sure.length,
            needsChoice: proposals.length - sure.length,
          },
          operations: sure.slice(0, 200).map((x) => ({
            type: "replace",
            itemId: x.itemId,
            videoId: x.replacement.videoId,
          })),
          proposals: proposals.slice(a.offset, end),
          ...(end < proposals.length && { nextOffset: end }),
          ...(stopped && { stopped }),
        };
      }
      const wanted = [...new Set(a.videoIds)];
      const sources = await loadVideos(userId, a.connectionId, wanted, parts);
      const finder = matchFinder(userId, a.connectionId, a.prefer);
      const results = [],
        remaining: string[] = [];
      for (const videoId of wanted) {
        const video = sources.get(videoId);
        if (!video) {
          results.push({ videoId, unavailable: true, candidates: [] });
          continue;
        }
        const candidates = await finder.find(video);
        if (!candidates) {
          remaining.push(videoId);
          continue;
        }
        const source = describeSong(video);
        results.push({
          videoId,
          source: {
            artist: source.artist,
            song: source.title,
            ...songSummary(source),
          },
          candidates: candidates.slice(0, a.maxCandidates),
        });
      }
      return {
        results,
        remaining,
        ...(finder.stopped && { stopped: finder.stopped }),
      };
    },
  }),
];
