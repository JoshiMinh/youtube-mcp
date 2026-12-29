// What can be told about a song from YouTube's own video data. The API has no
// ISRC or "official artist" field, so these are estimates that carry evidence.
// "official_video" is a music video (MV). The format says what kind of upload
// it is; `official` says whether it seems to come from the rights holder.
export type Format =
  | "official_audio"
  | "official_video"
  | "lyric_video"
  | "visualizer"
  | "performance_video"
  | "unknown";

export type Song = {
  videoId: string;
  rawTitle: string;
  channel: string;
  artist: string;
  title: string;
  album?: string;
  label?: string;
  releaseDate?: string;
  format: Format;
  // How sure the format is, from 0 to 1.
  confidence: number;
  official: "yes" | "likely" | "unknown";
  // What makes this a different recording, such as live or remix.
  variants: string[];
  isMusic: boolean;
  evidence: string[];
  durationSeconds: number;
};

export function seconds(iso: unknown) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    String(iso || ""),
  );
  if (!match) return 0;
  const [, d = 0, h = 0, m = 0, s = 0] = match;
  return Number(d) * 86400 + Number(h) * 3600 + Number(m) * 60 + Number(s);
}

// Keeps letters, combining marks and numbers of every script.
export const plain = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

const variantRules: [string, RegExp][] = [
  // "Live" alone is often part of a song's name.
  [
    "live",
    /[([][^)\]]*\blive\b|\blive (at|from|in|on)\b|[-–—|]\s*live(\s+version)?\s*$/i,
  ],
  ["remix", /\b(remix|rmx)\b/i],
  ["cover", /[([][^)\]]*\bcover\b|\bcover(ed)? by\b|\bcover\s*$/i],
  ["acoustic", /\bacoustic\b/i],
  ["instrumental", /\binstrumental\b/i],
  ["karaoke", /\bkaraoke\b/i],
  ["sped up", /\b(sped[ -]?up|nightcore)\b/i],
  ["slowed", /\bslowed\b/i],
];

const noise =
  /\s*[([【][^)\]】]*\b(official|video|audio|lyrics?|visuali[sz]er|mv|m\/v|hd|4k|remaster(ed)?|performance|feat|ft|live|remix|cover|acoustic|instrumental|karaoke|sped|slowed)\b[^)\]】]*[)\]】]/gi;
const trailing =
  /\s+((official\s+)?(music\s+video|lyrics?\s+video|official\s+(video|audio|mv)|m\/?v)|(feat|ft)\.\s+.*)\s*$/i;

// The first rule that fits names the format, with how sure that rule is.
const formatRules: [Format, RegExp, number][] = [
  ["lyric_video", /\blyrics?\b/i, 0.9],
  ["visualizer", /\bvisuali[sz]er\b/i, 0.9],
  [
    "performance_video",
    /\b(performance video|official performance|performance ver(sion|\.)?)/i,
    0.8,
  ],
  [
    "official_video",
    /official\s+(music\s+)?(video|mv|m\/v)\b|[([](mv|m\/v)[)\]]/i,
    0.9,
  ],
  // Outside brackets, only capitals: "mv" turns up inside other words.
  ["official_video", /\bM\/?V\b/, 0.8],
  ["official_audio", /official\s+audio/i, 0.9],
  ["official_audio", /[([]\s*audio\s*[)\]]/i, 0.7],
];

function formatOf(title: string, topic: boolean): [Format, number] {
  const rule = formatRules.find(([, pattern]) => pattern.test(title));
  if (rule) return [rule[0], rule[2]];
  return topic ? ["official_audio", 0.95] : ["unknown", 0];
}

// Takes a videos.list resource, or anything shaped like one.
export function describeSong(video: Record<string, any>): Song {
  const snippet = video.snippet || {};
  const rawTitle = String(snippet.title || ""),
    channel = String(snippet.channelTitle || ""),
    description = String(snippet.description || "");
  const topic = channel.endsWith(" - Topic");
  const [format, confidence] = formatOf(rawTitle, topic);
  // Whether the artist was read from somewhere other than the channel name.
  let credited = false;
  const song: Song = {
    videoId: String(video.id || ""),
    rawTitle,
    channel,
    artist: "",
    title: "",
    format,
    confidence,
    official: "unknown",
    variants: variantRules
      .filter(([, rule]) => rule.test(rawTitle))
      .map(([name]) => name),
    isMusic:
      snippet.categoryId === "10" ||
      topic ||
      (video.topicDetails?.topicCategories || []).some((url: string) =>
        /music/i.test(url),
      ),
    evidence: [],
    durationSeconds: seconds(video.contentDetails?.duration),
  };
  if (topic && description.startsWith("Provided to YouTube by ")) {
    // Auto-generated uploads carry the label's own credits.
    const [label, credits = "", album] = description.split(/\n\s*\n/);
    const [title, ...artists] = credits.split(" · ");
    song.label = label.replace("Provided to YouTube by ", "").trim();
    song.album = album?.trim();
    song.releaseDate = /Released on: (\d{4}-\d{2}-\d{2})/.exec(
      description,
    )?.[1];
    song.title = title.replace(noise, "").trim();
    song.artist = artists[0]?.trim() || channel.replace(/ - Topic$/, "");
  } else {
    const cleaned = rawTitle.replace(noise, "").replace(trailing, "").trim();
    const parts = cleaned.split(/\s+[-–—|]\s+/);
    const uploader = channel
      .replace(/ - Topic$/, "")
      .replace(/VEVO$/i, "")
      .replace(/\s+official$/i, "")
      .trim();
    if (!topic && parts.length > 1) {
      credited = true;
      song.artist = parts[0].trim();
      song.title = parts[1].trim();
    } else {
      song.artist = uploader;
      song.title = cleaned;
    }
  }
  const squash = (x: string) => plain(x).replaceAll(" ", "");
  const vevo = /VEVO$/i.test(channel);
  const ownChannel =
    credited &&
    squash(channel.replace(/\s+official$/i, "")) === squash(song.artist);
  const saysOfficial = /\bofficial\b/i.test(rawTitle),
    licensed = !!video.contentDetails?.licensedContent;
  if (topic) song.evidence.push("Auto-generated Topic channel");
  else if (vevo) song.evidence.push("VEVO channel");
  else if (ownChannel) song.evidence.push("Channel name matches the artist");
  if (saysOfficial) song.evidence.push("Title says official");
  if (licensed) song.evidence.push("Claimed by a content partner");
  if (topic || vevo) song.official = "yes";
  else if (ownChannel || (saysOfficial && licensed)) song.official = "likely";
  return song;
}

export const songKey = (song: Song) =>
  [
    plain(song.artist),
    plain(song.title),
    [...song.variants].sort().join(" "),
  ].join("|");

function similarity(a: string, b: string) {
  const left = new Set(plain(a).split(" ").filter(Boolean)),
    right = new Set(plain(b).split(" ").filter(Boolean));
  if (!left.size || !right.size) return 0;
  const shared = [...left].filter((x) => right.has(x)).length;
  return shared / (left.size + right.size - shared);
}

export function matchSong(source: Song, candidate: Song, prefer = "any") {
  const title = similarity(source.title, candidate.title);
  const squash = (x: string) => plain(x).replaceAll(" ", "");
  const artist =
    squash(source.artist) &&
    squash(candidate.channel + candidate.artist).includes(squash(source.artist))
      ? 1
      : similarity(source.artist, candidate.artist);
  const gap =
    source.durationSeconds && candidate.durationSeconds
      ? Math.abs(source.durationSeconds - candidate.durationSeconds)
      : Infinity;
  const sameVariants =
    [...source.variants].sort().join() ===
    [...candidate.variants].sort().join();
  let score =
    0.45 * title + 0.25 * artist + (gap <= 3 ? 0.2 : gap <= 10 ? 0.1 : 0);
  score = sameVariants ? score + 0.1 : score / 2;
  if (candidate.format === prefer) score += 0.1;
  if (candidate.official !== "unknown") score += 0.05;
  const named = title >= 0.6 && artist >= 0.5 && sameVariants;
  // High is safe to use without listening: right names, the wanted kind of
  // upload from the rights holder, and nearly the same length. Music videos
  // often add an intro or outro, so a longer gap only lowers the confidence.
  const high =
    named &&
    title >= 0.8 &&
    artist >= 0.8 &&
    gap <= 10 &&
    candidate.official !== "unknown" &&
    (prefer === "any" || candidate.format === prefer);
  const withVideo = [source.format, candidate.format].includes(
    "official_video",
  );
  const medium = named && gap <= (withVideo ? 90 : 10);
  return {
    score: Math.round(Math.min(score, 1) * 100) / 100,
    confidence: high ? "high" : medium ? "medium" : "low",
    sameRecording: !named ? "unlikely" : gap <= 3 ? "likely" : "possible",
    reasons: [
      `title ${Math.round(title * 100)}% alike`,
      `artist ${Math.round(artist * 100)}% alike`,
      gap === Infinity ? "length unknown" : `length differs by ${gap}s`,
      sameVariants ? "same kind of recording" : "different kind of recording",
    ],
  };
}
