// Pins the exact write steps a playlist plan proposes.
import { describe, it, expect, vi } from "vitest";
import { planPlaylist } from "../src/server/operations";

const saved = vi.hoisted(() => ({ data: undefined as any }));
vi.mock("../src/server/store", () => ({
  atomic: async (run: (tx: unknown) => Promise<unknown>) => run({}),
  getOwned: async () => ({}),
  create: async (_name: string, data: unknown) => {
    saved.data = data;
    return { id: "op" };
  },
}));
vi.mock("../src/server/youtube", () => {
  const item = (id: string, videoId: string, title: string) => ({
    id,
    snippet: { title },
    contentDetails: { videoId },
  });
  return {
    connection: async () => ({ channel_id: "channel" }),
    youtube: async () => ({
      items: [
        {
          snippet: { channelId: "channel" },
          status: { privacyStatus: "private" },
        },
      ],
    }),
    playlistItems: async (_user: string, _conn: string, playlist: string) =>
      playlist === "list"
        ? [
            item("1", "b", "Beta"),
            item("2", "a", "Alpha"),
            item("3", "b", "Beta"),
          ]
        : [item("4", "c", "Gamma"), item("5", "a", "Alpha")],
  };
});

describe("playlist plans", () => {
  it.each([
    { action: "sort" },
    { action: "sort", direction: "descending" },
    { action: "deduplicate" },
    { action: "merge", sourcePlaylistIds: ["other"], title: "Both" },
  ])("$action $direction", async (input) => {
    await planPlaylist("user", "connection", { playlistId: "list", ...input });
    // JSON keeps key order, which the stored digest depends on.
    expect(JSON.stringify(saved.data.steps)).toMatchSnapshot();
    expect(saved.data.snapshot).toMatchSnapshot();
  });
});
