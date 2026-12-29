// Version search. Results are saved for 30 days, so that a song is searched for
// once however often a conversion is run.
import { get, ref } from "../store";
import { digest } from "../security";
import { youtube } from "../youtube";
import { AppError } from "../errors";
import { describeSong, matchSong, type Song } from "../music";
import { loadItems, loadVideos } from "./items";

export const MATCH_DAYS = 30;
export const VIDEO_PARTS = "snippet,contentDetails,status,topicDetails";
export type Prefer = "official_audio" | "official_video" | "any";

export const songSummary = (song: Song) => ({
  videoId: song.videoId,
  title: song.rawTitle,
  channel: song.channel,
  format: song.format,
  official: song.official,
  variants: song.variants,
  durationSeconds: song.durationSeconds,
  evidence: song.evidence,
});

export type Candidate = ReturnType<typeof songSummary> &
  ReturnType<typeof matchSong> & { current?: boolean };

const matchId = (userId: string, videoId: string, prefer: Prefer) =>
  digest({ userId, videoId, prefer });

export async function savedMatches(
  userId: string,
  videoId: string,
  prefer: Prefer,
): Promise<Candidate[] | null> {
  const row = await get("app_matches", matchId(userId, videoId, prefer));
  return row && new Date(row.expires_at).getTime() > Date.now()
    ? row.candidates
    : null;
}

// Costs one search from the daily allowance.
export async function searchMatches(
  userId: string,
  connectionId: string,
  video: Record<string, any>,
  prefer: Prefer,
) {
  const source = describeSong(video);
  const found = await youtube(userId, connectionId, "search", {
    part: "snippet",
    type: "video",
    videoCategoryId: "10",
    maxResults: 15,
    q: [
      source.artist,
      source.title,
      ...source.variants,
      prefer === "any" ? "" : prefer.replace("_", " "),
    ]
      .filter(Boolean)
      .join(" "),
  });
  const videos = await loadVideos(
    userId,
    connectionId,
    (found.items || []).map((x: any) => String(x.id?.videoId || "")),
    VIDEO_PARTS,
  );
  const candidates: Candidate[] = [...videos.values()]
    .map((x) => {
      const song = describeSong(x);
      return {
        ...songSummary(song),
        ...matchSong(source, song, prefer),
        ...(song.videoId === source.videoId && { current: true }),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  const id = matchId(userId, source.videoId, prefer);
  await ref("app_matches", id).set({
    id,
    user_id: userId,
    connection_id: connectionId,
    candidates,
    created_at: new Date(),
    expires_at: new Date(Date.now() + MATCH_DAYS * 86400000),
  });
  return candidates;
}

// Saved results, or a new search while the allowance and the request allow one.
export function matchFinder(
  userId: string,
  connectionId: string,
  prefer: Prefer,
) {
  const deadline = Date.now() + 40000;
  const finder = {
    stopped: undefined as string | undefined,
    async find(video: Record<string, any>) {
      const saved = await savedMatches(userId, String(video.id), prefer);
      if (saved) return saved;
      if (finder.stopped) return null;
      if (Date.now() > deadline) {
        finder.stopped = "Run this again to search the rest.";
        return null;
      }
      try {
        return await searchMatches(userId, connectionId, video, prefer);
      } catch (error) {
        if (!(error instanceof AppError && error.code === "quota_exhausted"))
          throw error;
        finder.stopped = error.message;
        return null;
      }
    },
  };
  return finder;
}

// Proposes, without changing anything, how to turn a playlist's songs into the
// wanted kind of upload.
export async function proposeConversion(
  userId: string,
  connectionId: string,
  playlistId: string,
  prefer: Exclude<Prefer, "any">,
  itemIds?: string[],
) {
  const all = await loadItems(userId, connectionId, playlistId);
  const position = new Map(all.map((x, i) => [x.id, i]));
  const wanted = itemIds && new Set(itemIds);
  const items = wanted ? all.filter((x) => wanted.has(x.id)) : all;
  if (wanted && items.length !== wanted.size)
    throw new AppError(
      "wrong_playlist",
      "Each item must belong to the specified playlist, once.",
    );
  const videos = await loadVideos(
    userId,
    connectionId,
    items.map((x) => x.videoId),
    VIDEO_PARTS,
  );
  const finder = matchFinder(userId, connectionId, prefer);
  const counts = {
    items: items.length,
    alreadyThere: 0,
    notMusic: 0,
    unavailable: 0,
    noMatch: 0,
    notSearched: 0,
  };
  const proposals = [];
  for (const item of items) {
    const video = videos.get(item.videoId);
    if (!video) {
      counts.unavailable++;
      continue;
    }
    const song = describeSong(video);
    if (!song.isMusic) counts.notMusic++;
    else if (song.format === prefer && song.official !== "unknown")
      counts.alreadyThere++;
    else {
      const candidates = await finder.find(video);
      if (!candidates) {
        counts.notSearched++;
        continue;
      }
      // Another kind of upload is no help to a conversion, however sure.
      const usable = candidates.filter(
        (x) => !x.current && [prefer, "unknown"].includes(x.format),
      );
      const best =
        usable.find((x) => x.confidence === "high") ||
        usable.find((x) => x.confidence === "medium");
      if (!best) counts.noMatch++;
      else
        proposals.push({
          itemId: item.id,
          position: position.get(item.id),
          videoId: item.videoId,
          title: item.title,
          format: song.format,
          durationSeconds: song.durationSeconds,
          confidence: best.confidence,
          score: best.score,
          reasons: best.reasons,
          replacement: {
            videoId: best.videoId,
            title: best.title,
            channel: best.channel,
            format: best.format,
            durationSeconds: best.durationSeconds,
          },
        });
    }
  }
  return { counts, proposals, stopped: finder.stopped };
}
