// Playlist items and videos as the planner sees them.
import { youtube, playlistItems } from "../youtube";
import { seconds } from "../music";
import type { Item } from "./arrange";

export function toItems(raw: Record<string, any>[]): Item[] {
  return raw.map((x) => {
    const videoId = String(
      x.contentDetails?.videoId || x.snippet?.resourceId?.videoId || "",
    );
    const title = String(x.snippet?.title || "");
    return {
      id: String(x.id),
      videoId,
      title,
      channel: String(x.snippet?.videoOwnerChannelTitle || ""),
      addedAt: String(x.snippet?.publishedAt || ""),
      publishedAt: String(x.contentDetails?.videoPublishedAt || ""),
      // YouTube keeps a placeholder for videos that are gone or hidden.
      unavailable:
        !videoId ||
        (!x.snippet?.videoOwnerChannelId &&
          /^(Deleted|Private) video$/.test(title)),
    };
  });
}

// Videos by ID. A video that is missing here is unavailable to this channel.
export async function loadVideos(
  userId: string,
  connectionId: string,
  ids: string[],
  part = "snippet",
) {
  const found = new Map<string, Record<string, any>>();
  const wanted = [...new Set(ids.filter(Boolean))];
  for (let at = 0; at < wanted.length; at += 50) {
    const data = await youtube(userId, connectionId, "videos", {
      part,
      id: wanted.slice(at, at + 50).join(","),
    });
    for (const video of data.items || []) found.set(String(video.id), video);
  }
  return found;
}

// Adds lengths, counts and availability, at one quota unit per 50 videos.
export async function withDetails(
  userId: string,
  connectionId: string,
  items: Item[],
) {
  const videos = await loadVideos(
    userId,
    connectionId,
    items.map((x) => x.videoId),
    "snippet,contentDetails,statistics,topicDetails",
  );
  return items.map((item) => {
    const video = videos.get(item.videoId);
    return {
      ...item,
      video,
      unavailable: item.unavailable || !video,
      duration: seconds(video?.contentDetails?.duration),
      views: Number(video?.statistics?.viewCount || 0),
      likes: Number(video?.statistics?.likeCount || 0),
    };
  });
}

export async function loadItems(
  userId: string,
  connectionId: string,
  playlistId: string,
) {
  return toItems(await playlistItems(userId, connectionId, playlistId));
}
