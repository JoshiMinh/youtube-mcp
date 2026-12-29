// Pins the exact write steps a playlist plan proposes.
import { describe, it, expect, vi } from "vitest";
import { planPlaylist } from "../src/server/operations";
import {
  planEdit,
  planTransfer,
  planRestore,
} from "../src/server/playlists/plans";
import { applyStep, type Results } from "../src/server/steps";

const saved = vi.hoisted(() => ({ data: undefined as any }));
vi.mock("../src/server/store", () => ({
  atomic: async (run: (tx: unknown) => Promise<unknown>) => run({}),
  getOwned: async () => ({}),
  create: async (_name: string, data: unknown) => {
    saved.data = data;
    return { id: "op" };
  },
}));
vi.mock("../src/server/playlists/backups", () => ({
  getBackup: async () => ({
    connectionId: "connection",
    playlistId: "list",
    title: "Old",
    description: "",
    items: ["a", "b", "gone", "d"].map((videoId) => ({
      videoId,
      title: videoId,
    })),
  }),
}));
vi.mock("../src/server/youtube", () => {
  const item = (id: string, videoId: string, title: string) => ({
    id,
    snippet: { title },
    contentDetails: { videoId },
  });
  return {
    connection: async () => ({ channel_id: "channel" }),
    youtube: async (
      _user: string,
      _conn: string,
      path: string,
      params: { id: string },
    ) => ({
      items:
        path === "videos"
          ? params.id
              .split(",")
              .filter((id) => id !== "gone")
              .map((id) => ({ id, snippet: { title: id.toUpperCase() } }))
          : [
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

const videos: Record<string, string> = {
  "1": "b",
  "2": "a",
  "3": "b",
  "4": "c",
  "5": "a",
};
// What each playlist holds once every saved step has run.
function outcome() {
  const state = structuredClone(saved.data.snapshot) as {
    playlistId: string;
    ids: string[];
  }[];
  const names = { ...videos };
  const results: Results = [];
  saved.data.steps.forEach((step: any, i: number) => {
    results.push({ id: "new" + i });
    if (step.method === "POST" && step.path === "playlistItems")
      names["new" + i] = step.body.snippet.resourceId.videoId;
    applyStep(state, saved.data.steps, i, results);
  });
  return Object.fromEntries(
    state.map((p) => [p.playlistId, p.ids.map((id) => names[id])]),
  );
}
const target = { requestId: undefined as any, sourcePlaylistIds: ["other"] };

describe("edit, transfer and restore plans", () => {
  it("replaces a video in place and rejects an unavailable one", async () => {
    const edit = (videoId: string) =>
      planEdit("user", "connection", {
        requestId: undefined as any,
        playlistId: "list",
        operations: [{ type: "replace", itemId: "2", videoId }],
      });
    await edit("z");
    expect(outcome()).toEqual({ list: ["b", "z", "b"] });
    expect(saved.data.summary).toEqual(["Replace “Alpha” with “Z” at 2"]);
    await expect(edit("gone")).rejects.toThrow("unavailable: gone");
  });
  it("mirrors the source into the target", async () => {
    await planTransfer("user", "connection", {
      ...target,
      targetPlaylistId: "list",
      mode: "mirror",
      skipExisting: true,
    });
    expect(outcome()).toEqual({ list: ["c", "a"] });
  });
  it("moves videos, removing each from the source once it has arrived", async () => {
    await planTransfer("user", "connection", {
      ...target,
      targetPlaylistId: "list",
      mode: "move",
      skipExisting: true,
    });
    expect(outcome()).toEqual({ list: ["b", "a", "b", "c"], other: [] });
    const removals = saved.data.steps.filter((s: any) => s.method === "DELETE");
    // "c" waits for its insert; "a" was already in the target.
    expect(removals.map((s: any) => s.requires)).toEqual([0, undefined]);
  });
  it("copies into a new private playlist", async () => {
    await planTransfer("user", "connection", {
      ...target,
      newTitle: "Copy",
      mode: "copy",
      skipExisting: true,
    });
    expect(saved.data.steps).toHaveLength(3);
    expect(saved.data.steps[0].body.status.privacyStatus).toBe("private");
    expect(saved.data.snapshot).toEqual([]);
  });
  it("restores a backup, reporting what cannot come back", async () => {
    const result = await planRestore("user", "connection", {
      requestId: undefined as any,
      backupId: "backup",
    });
    expect(result).toMatchObject({ cannotRestore: 1 });
    expect(outcome()).toEqual({ list: ["a", "b", "d"] });
    expect(saved.data.summary).toContain(
      "Cannot restore unavailable video “gone”",
    );
  });
});
