// Planning a playlist's conversion: what is skipped, what is searched, and what
// is remembered.
import { describe, it, expect, vi } from "vitest";
import { musicTools } from "../src/server/tools/music";
import { youtube, playlistItems } from "../src/server/youtube";
import { AppError } from "../src/server/errors";

const saved = vi.hoisted(() => new Map<string, any>());
vi.mock("../src/server/store", () => ({
  get: async (_collection: string, id: string) => saved.get(id),
  ref: (_collection: string, id: string) => ({
    set: async (row: any) => void saved.set(id, row),
  }),
}));
vi.mock("../src/server/youtube", () => ({
  youtube: vi.fn(),
  playlistItems: vi.fn(),
}));

const video = (
  id: string,
  title: string,
  channelTitle: string,
  { duration = "PT3M20S", categoryId = "10" } = {},
) => ({
  id,
  snippet: { title, channelTitle, categoryId, description: "" },
  contentDetails: { duration },
});
const videos = [
  video("done", "First", "Artist - Topic"),
  video("mv", "Artist - Second (Official Music Video)", "ArtistVEVO", {
    duration: "PT4M",
  }),
  video("talk", "An interview", "Someone", { categoryId: "22" }),
  video("mv2", "Artist - Third (Official Music Video)", "ArtistVEVO"),
  video("second", "Second", "Artist - Topic"),
  video("third", "Third", "Artist - Topic"),
  // The right song, but not the kind of upload asked for.
  video("lyrics", "Artist - Third (Lyrics)", "ArtistVEVO"),
];

describe("playlist conversion", () => {
  it("skips what needs no search, stops at the allowance and reuses results", async () => {
    vi.mocked(playlistItems).mockResolvedValue(
      ["done", "mv", "talk", "gone", "mv2"].map((videoId) => ({
        id: "item-" + videoId,
        snippet: { title: videoId },
        contentDetails: { videoId },
      })),
    );
    let allowance = 1;
    const searches: string[] = [];
    vi.mocked(youtube).mockImplementation(
      async (_user, _connection, path, params: any) => {
        if (path === "videos") {
          const ids = params.id.split(",");
          return { items: videos.filter((x) => ids.includes(x.id)) };
        }
        if (!allowance--) throw new AppError("quota_exhausted", "No searches");
        searches.push(params.q);
        const found = params.q.includes("Second")
          ? ["second"]
          : ["third", "lyrics"];
        return { items: found.map((videoId) => ({ id: { videoId } })) };
      },
    );
    const tool = musicTools.find(
      (x) => x.name === "youtube_find_music_versions",
    )!;
    const run = () =>
      tool.run(
        { userId: "u", scopes: ["youtube:read"] } as any,
        tool.input.parse({
          connectionId: "11111111-1111-4111-8111-111111111111",
          playlistId: "mix",
        }) as any,
      ) as Promise<any>;

    const first = await run();
    expect(first.counts).toMatchObject({
      items: 5,
      alreadyThere: 1,
      notMusic: 1,
      unavailable: 1,
      notSearched: 1,
    });
    expect(first.stopped).toBe("No searches");
    // The video's longer intro keeps this one for the owner to confirm.
    expect(first.proposals).toMatchObject([
      { itemId: "item-mv", position: 1, confidence: "medium" },
    ]);
    expect(first.operations).toEqual([]);

    allowance = 1;
    const second = await run();
    expect(searches).toHaveLength(2);
    expect(second.counts).toMatchObject({ notSearched: 0, high: 1 });
    expect(second.operations).toEqual([
      { type: "replace", itemId: "item-mv2", videoId: "third" },
    ]);
  });
});
