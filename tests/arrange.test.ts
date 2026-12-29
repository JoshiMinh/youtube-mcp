// The planner: whatever it proposes, applying the steps gives the playlist that
// was asked for.
import { describe, it, expect } from "vitest";
import {
  arrange,
  applyOperations,
  reorder,
  sortItems,
  duplicates,
  compare,
  followOrder,
  type Entry,
  type Item,
} from "../src/server/playlists/arrange";
import { applyStep, type Results } from "../src/server/steps";
import type { Step } from "../src/server/operations";

const item = (id: string, extra: Partial<Item> = {}): Item => ({
  id,
  videoId: "v" + id,
  title: "Song " + id,
  channel: "Channel",
  addedAt: "",
  publishedAt: "",
  unavailable: false,
  ...extra,
});

// Runs the steps the way a job does, failing the inserts listed in `fail`.
function run(current: Item[], steps: Step[], fail: number[] = []) {
  const state = [{ playlistId: "p", ids: current.map((x) => x.id) }];
  const videos = new Map(current.map((x) => [x.id, x.videoId]));
  const results: Results = [];
  steps.forEach((step, i) => {
    const skipped =
      fail.includes(i) ||
      (step.requires !== undefined && !results[step.requires]);
    results.push(skipped ? null : { id: "new" + i });
    if (!skipped && step.method === "POST")
      videos.set("new" + i, step.body!.snippet.resourceId.videoId);
    applyStep(state, steps, i, results);
  });
  return state[0].ids.map((id) => videos.get(id));
}

// A small repeatable random source.
let seed = 7;
const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;

function longestIncreasing(values: number[]) {
  const tails: number[] = [];
  for (const value of values) {
    const at = tails.findIndex((x) => x > value);
    if (at < 0) tails.push(value);
    else tails[at] = value;
  }
  return tails.length;
}

describe("playlist planner", () => {
  it("reaches any target with the fewest writes", () => {
    for (let round = 0; round < 300; round++) {
      const current = Array.from({ length: random(9) }, (_, i) =>
        item(String(i)),
      );
      const kept = current
        .map((x, i) => ({ x, i, key: random(1000) }))
        .filter(() => random(4) > 0)
        .sort((a, b) => a.key - b.key);
      const target: Entry[] = kept.map((k) => ({ itemId: k.x.id }));
      const inserts = random(3);
      for (let i = 0; i < inserts; i++)
        target.splice(random(target.length + 1), 0, {
          videoId: `added${round}-${i}`,
        });
      const { steps } = arrange("p", current, target);
      expect(run(current, steps)).toEqual(
        target.map((e) =>
          "videoId" in e
            ? e.videoId
            : current.find((x) => x.id === e.itemId)!.videoId,
        ),
      );
      expect(steps.length).toBe(
        current.length -
          kept.length +
          inserts +
          (kept.length - longestIncreasing(kept.map((k) => k.i))),
      );
    }
  });
  it("never moves an unavailable video", () => {
    const current = [
      item("1"),
      item("2", { unavailable: true }),
      item("3"),
      item("4"),
    ];
    const { steps } = arrange(
      "p",
      current,
      ["3", "4", "2", "1"].map((itemId) => ({ itemId })),
    );
    expect(steps.map((s) => s.body?.id)).not.toContain("2");
    expect(run(current, steps)).toEqual(["v3", "v4", "v2", "v1"]);
    const two = [
      item("1", { unavailable: true }),
      item("2", { unavailable: true }),
    ];
    expect(() => arrange("p", two, [{ itemId: "2" }, { itemId: "1" }])).toThrow(
      "cannot be moved",
    );
  });
  it("replaces in place, and keeps the old video if the new one fails", () => {
    const current = [item("1"), item("2"), item("3")];
    const target = applyOperations(current, [
      { type: "replace", itemId: "2", videoId: "better" },
    ]);
    const { steps, summary } = arrange("p", current, target);
    expect(steps).toHaveLength(2);
    expect(steps[1]).toMatchObject({ method: "DELETE", requires: 0 });
    expect(summary).toEqual(["Replace “Song 2” with “better” at 2"]);
    expect(run(current, steps)).toEqual(["v1", "better", "v3"]);
    expect(run(current, steps, [0])).toEqual(["v1", "v2", "v3"]);
  });
  it("keeps later videos in order when an insert is skipped", () => {
    const current = [item("1"), item("2")];
    const target = applyOperations(current, [
      { type: "insert", videoIds: ["a", "b", "c"], afterItemId: "1" },
    ]);
    const { steps } = arrange("p", current, target);
    expect(run(current, steps)).toEqual(["v1", "a", "b", "c", "v2"]);
    expect(run(current, steps, [1])).toEqual(["v1", "a", "c", "v2"]);
    expect(run(current, steps, [0, 1])).toEqual(["v1", "c", "v2"]);
  });
  it("applies move, insert and remove in turn", () => {
    const current = ["1", "2", "3", "4"].map((id) => item(id));
    const target = applyOperations(current, [
      { type: "move", itemIds: ["4", "3"], beforeItemId: "1" },
      { type: "insert", videoIds: ["x"], toIndex: 0 },
      { type: "remove", itemIds: ["2"] },
    ]);
    expect(run(current, arrange("p", current, target).steps)).toEqual([
      "x",
      "v4",
      "v3",
      "v1",
    ]);
  });
  it("rejects items that are not in the playlist", () => {
    const current = [item("1")];
    expect(() =>
      applyOperations(current, [{ type: "remove", itemIds: ["9"] }]),
    ).toThrow("must belong");
    expect(() => reorder(current, ["1", "1"])).toThrow("must belong");
    expect(() =>
      applyOperations(current, [
        { type: "insert", videoIds: ["x"], toIndex: 0, afterItemId: "1" },
      ]),
    ).toThrow("only one");
  });
  it("reorders only the listed items", () => {
    const current = ["1", "2", "3", "4"].map((id) => item(id));
    expect(reorder(current, ["4", "2"])).toEqual(
      ["1", "4", "3", "2"].map((itemId) => ({ itemId })),
    );
  });
  it("sorts by several fields and leaves unavailable videos last", () => {
    const items = [
      item("1", { channel: "b", duration: 10 }),
      item("2", { unavailable: true }),
      item("3", { channel: "a", duration: 5 }),
      item("4", { channel: "a", duration: 9 }),
    ];
    expect(
      sortItems(items, [
        { field: "channel" },
        { field: "duration", direction: "descending" },
      ]).map((x) => x.id),
    ).toEqual(["4", "3", "1", "2"]);
  });
  it("finds repeated videos and repeated songs", () => {
    const items = [
      item("1", { videoId: "a", title: "Artist - Tune", duration: 200 }),
      item("2", { videoId: "a", title: "Artist - Tune", duration: 200 }),
      item("3", {
        videoId: "b",
        title: "Artist - Tune (Official Video)",
        duration: 202,
      }),
      item("4", { videoId: "c", title: "Artist - Tune (Live)", duration: 200 }),
      item("5", { videoId: "d", title: "Artist - Tune", duration: 400 }),
    ];
    const ids = (match: "video" | "song") =>
      duplicates(items, match).map((g) => g.map((x) => x.id));
    expect(ids("video")).toEqual([["1", "2"]]);
    expect(ids("song")).toEqual([["1", "2", "3"]]);
  });
  it("compares contents and order", () => {
    expect(
      compare([
        { playlistId: "a", items: [item("1"), item("2"), item("3")] },
        { playlistId: "b", items: [item("2"), item("1"), item("4")] },
      ]),
    ).toEqual({
      inAll: ["v1", "v2"],
      onlyIn: [
        { playlistId: "a", videoIds: ["v3"] },
        { playlistId: "b", videoIds: ["v4"] },
      ],
      sameOrder: false,
      outOfOrder: [{ playlistId: "b", videoIds: ["v1"] }],
    });
  });
  it("takes another playlist's order for the videos they share", () => {
    const current = [
      item("1"),
      item("2"),
      item("3", { unavailable: true }),
      item("4"),
    ];
    const source = [item("4"), item("3"), item("9"), item("1")];
    const { steps } = arrange("p", current, followOrder(current, source));
    // Only the shared videos trade places; nothing is added or removed.
    expect(steps.every((s) => s.method === "PUT")).toBe(true);
    expect(run(current, steps)).toEqual(["v4", "v2", "v3", "v1"]);
  });
});
