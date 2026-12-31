import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import {
  store,
  create,
  get,
  getOwned,
  list,
  ref,
  update,
} from "../src/server/store";
import { operation, propose } from "../src/server/operations";
import { planEdit } from "../src/server/playlists/plans";
import { start, resume, job, cancel } from "../src/server/jobs";
import { AppError } from "../src/server/errors";
import { GET as maintenance } from "../src/app/api/maintenance/route";
vi.mock("../src/server/youtube", () => ({
  youtube: vi.fn(),
  playlistItems: vi.fn(),
  connection: vi.fn(),
}));
import {
  youtube,
  playlistItems,
  connection as owner,
} from "../src/server/youtube";
const A = "user-a",
  B = "user-b",
  connection = "11111111-1111-4111-8111-111111111111";
beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST)
    throw new Error("Firestore emulator required");
  process.env.FIREBASE_PROJECT_ID = "demo-youtube-mcp-store";
  for (const c of await store().listCollections())
    await store().recursiveDelete(c);
  await create(
    "app_connections",
    {
      user_id: A,
      status: "active",
      channel_id: "channel",
      title: "Channel",
      permissions: ["read", "write"],
    },
    connection,
  );
});
afterAll(async () => store().terminate());
async function newOperation() {
  return (
    await create("app_operations", {
      user_id: A,
      connection_id: connection,
      kind: "delete_comment",
      parameters: {},
      snapshot: [],
      steps: [
        { path: "comments", method: "DELETE", params: { id: "comment" } },
      ],
      digest: "test",
      status: "ready",
      checkpoint_version: 1,
      expires_at: new Date(Date.now() + 86400000),
    })
  ).id;
}
describe("Firestore ownership and fenced jobs", () => {
  it("runs an owner write directly and removes completed activity", async () => {
    const id = await newOperation();
    vi.mocked(youtube).mockReset().mockResolvedValue({});
    await expect(operation(B, id)).rejects.toThrow("unavailable");
    await expect(start(B, id)).rejects.toThrow("unavailable");
    expect(youtube).not.toHaveBeenCalled();
    expect(await start(A, id)).toMatchObject({
      status: "completed",
      cursor: 1,
    });
    expect(youtube).toHaveBeenCalledTimes(1);
    await expect(start(A, id)).rejects.toThrow("unavailable");
    await expect(job(A, id)).rejects.toThrow("unavailable");
    expect(await get("app_operations", id)).toBeNull();
    expect(await list("app_job_steps", [["job_id", "==", id]])).toEqual([]);
    expect(await getOwned("app_connections", connection, A)).toMatchObject({
      id: connection,
    });
  });
  it("pauses at quota exhaustion and resumes undispatched work", async () => {
    const id = await newOperation();
    vi.mocked(youtube)
      .mockReset()
      .mockRejectedValueOnce(new AppError("quota_exhausted", "No quota", 429))
      .mockResolvedValue({});
    const paused = await start(A, id);
    expect(paused.status).toBe("paused");
    expect(paused.cursor).toBe(0);
    expect((await resume(A, paused.id)).status).toBe("completed");
  });
  it("never retries a lost write response", async () => {
    const id = await newOperation();
    vi.mocked(youtube)
      .mockReset()
      .mockRejectedValue(new AppError("write_uncertain", "Lost response", 503));
    const uncertain = await start(A, id);
    expect(uncertain.status).toBe("uncertain");
    await resume(A, uncertain.id);
    expect(youtube).toHaveBeenCalledTimes(1);
  });
});

// A manually sorted playlist that behaves like YouTube's.
function fakePlaylist(videoIds: string[], reject: string[] = []) {
  let next = 0;
  const items = videoIds.map((videoId) => ({ id: "item-" + videoId, videoId }));
  const item = (x: { id: string; videoId: string }) => ({
    id: x.id,
    snippet: { title: x.videoId, videoOwnerChannelId: "someone" },
    contentDetails: { videoId: x.videoId },
  });
  vi.mocked(owner)
    .mockReset()
    .mockResolvedValue({ channel_id: "channel" } as any);
  vi.mocked(playlistItems)
    .mockReset()
    .mockImplementation(async () => items.map(item));
  vi.mocked(youtube)
    .mockReset()
    .mockImplementation(
      async (_user, _conn, path, params: any, method = "GET", body?: any) => {
        if (path === "playlists")
          return {
            items: [
              {
                snippet: { channelId: "channel", title: "Mix" },
                status: { privacyStatus: "private" },
              },
            ],
          };
        if (path === "videos")
          return {
            items: params.id
              .split(",")
              .map((id: string) => ({ id, snippet: { title: id } })),
          };
        if (method === "DELETE") {
          items.splice(
            items.findIndex((x) => x.id === params.id),
            1,
          );
          return {};
        }
        const videoId = body.snippet.resourceId.videoId;
        if (reject.includes(videoId))
          throw new AppError("video_not_found", "That video is unavailable.");
        const moved =
          method === "PUT"
            ? items.splice(
                items.findIndex((x) => x.id === body.id),
                1,
              )[0]
            : { id: "new-" + next++, videoId };
        items.splice(body.snippet.position ?? items.length, 0, moved);
        return { id: moved.id };
      },
    );
  return () => items.map((x) => x.videoId);
}
const edit = (operations: any[], requestId = crypto.randomUUID()) =>
  planEdit(A, connection, { requestId, playlistId: "mix", operations }) as any;

describe("Firestore playlist jobs", () => {
  it("reuses a checkpoint for the same unfinished request", async () => {
    fakePlaylist(["a", "b"]);
    const requestId = crypto.randomUUID();
    const operations = [{ type: "remove", itemIds: ["item-a"] }];
    const first = await edit(operations, requestId);
    expect((await edit(operations, requestId)).operationId).toBe(
      first.operationId,
    );
    await expect(
      edit([{ type: "remove", itemIds: ["item-b"] }], requestId),
    ).rejects.toThrow("new requestId");
  });
  it("places videos correctly and skips a rejected one without keeping history", async () => {
    const videos = fakePlaylist(["a", "b", "c", "d"], ["gone"]);
    const { operationId } = await edit([
      { type: "replace", itemId: "item-b", videoId: "gone" },
      { type: "insert", videoIds: ["x"], afterItemId: "item-c" },
      { type: "move", itemIds: ["item-d"], toIndex: 0 },
    ]);
    const paused = await start(A, operationId);
    expect(paused).toMatchObject({ status: "paused" });
    expect(paused).toMatchObject({ error: "video_not_found" });
    const done = await resume(A, operationId, { skipFailed: true });
    // The rejected insert and the removal that depended on it.
    expect(done).toMatchObject({
      status: "completed",
      skipped: 2,
      remaining: 0,
    });
    expect(videos()).toEqual(["d", "a", "b", "c", "x"]);
    expect(await list("app_backups")).toEqual([]);
    expect(await get("app_jobs", operationId)).toBeNull();
  });
  it("keeps an unfinished job resumable for up to 48 hours", async () => {
    fakePlaylist([]);
    const steps = Array.from({ length: 25 }, (_, i) => ({
      path: "videos/rate",
      method: "POST" as const,
      params: { id: "v" + i, rating: "like" },
    }));
    vi.mocked(youtube).mockReset().mockResolvedValue({});
    const { operationId } = (await propose(
      A,
      connection,
      "set_video_rating",
      {},
      steps,
    )) as any;
    const first = await start(A, operationId);
    expect(first).toMatchObject({ status: "paused", remaining: 5 });
    const days =
      (new Date((await operation(A, operationId)).expires_at).getTime() -
        Date.now()) /
      86400000;
    expect(days).toBeGreaterThan(1.9);
    expect(days).toBeLessThanOrEqual(2);
    expect((await resume(A, operationId)).status).toBe("completed");
  });
  it("refuses a change larger than the checkpoint can hold", async () => {
    fakePlaylist([]);
    const steps = Array.from({ length: 2001 }, () => ({
      path: "videos/rate",
      method: "POST" as const,
      params: {},
    }));
    await expect(
      propose(A, connection, "set_video_rating", {}, steps),
    ).rejects.toThrow("Split the update");
  });
});
// Drops the response to the next write, before or after it takes effect.
function loseNextWrite(applied: boolean) {
  const serve = vi.mocked(youtube).getMockImplementation()!;
  let lost = false;
  vi.mocked(youtube).mockImplementation(async (...args) => {
    if (lost || (args[4] ?? "GET") === "GET") return serve(...args);
    lost = true;
    if (applied) await serve(...args);
    throw new AppError("write_uncertain", "Lost response", 503);
  });
  return serve;
}
const writes = (method: string) =>
  vi.mocked(youtube).mock.calls.filter((call) => call[4] === method).length;
async function run(operations: any[]) {
  const { operationId } = await edit(operations);
  return start(A, operationId);
}
const move = { type: "move", itemIds: ["item-c"], toIndex: 0 };
const insert = { type: "insert", videoIds: ["x"], toIndex: 1 };

describe("Firestore verification and lost responses", () => {
  it("returns verification with the completion response", async () => {
    const videos = fakePlaylist(["a", "b", "c"]);
    const serve = vi.mocked(youtube).getMockImplementation()!;
    // YouTube accepts the move but does not show it yet.
    vi.mocked(youtube).mockImplementation(async (...args) =>
      args[4] === "PUT" ? { id: "item-c" } : serve(...args),
    );
    const done = await run([move]);
    expect(done).toMatchObject({
      status: "completed",
      verification: { status: "unconfirmed" },
    });
    expect("verification" in done && done.verification?.differences).toEqual([
      "Playlist mix: the order is not the expected one",
    ]);
    await serve(A, connection, "playlistItems", {}, "PUT", {
      id: "item-c",
      snippet: { position: 0, resourceId: { videoId: "c" } },
    });
    await expect(job(A, done.id)).rejects.toThrow("unavailable");
    expect(videos()).toEqual(["c", "a", "b"]);
  });
  it("marks a write that happened as done instead of repeating it", async () => {
    for (const operation of [move, insert]) {
      const videos = fakePlaylist(["a", "b", "c"]);
      loseNextWrite(true);
      const lost = await run([operation]);
      expect(lost.status).toBe("uncertain");
      const done = await resume(A, lost.id);
      expect(done).toMatchObject({
        status: "completed",
        cursor: 1,
        verification: { status: "verified" },
      });
      expect(videos()).toEqual(
        operation === move ? ["c", "a", "b"] : ["a", "x", "b", "c"],
      );
      expect(writes(operation === move ? "PUT" : "POST")).toBe(1);
    }
  });
  it("sends a lost move again at once", async () => {
    const videos = fakePlaylist(["a", "b", "c"]);
    loseNextWrite(false);
    const lost = await run([move]);
    expect((await resume(A, lost.id)).status).toBe("completed");
    expect(videos()).toEqual(["c", "a", "b"]);
  });
  it("never duplicates an insert whose outcome is uncertain", async () => {
    const videos = fakePlaylist(["a", "b"]);
    loseNextWrite(false);
    const lost = await run([insert]);
    expect((await resume(A, lost.id)).status).toBe("uncertain");
    expect(writes("POST")).toBe(1);
    await update("app_job_steps", `${lost.id}_0`, {
      created_at: new Date(Date.now() - 11 * 60000),
    });
    expect((await resume(A, lost.id)).status).toBe("uncertain");
    expect(writes("POST")).toBe(1);
    expect(videos()).toEqual(["a", "b"]);
  });
  it("leaves a playlist that matches neither outcome for review", async () => {
    fakePlaylist(["a", "b", "c"]);
    const serve = loseNextWrite(false);
    const lost = await run([move]);
    await serve(A, connection, "playlistItems", { id: "item-a" }, "DELETE");
    expect((await resume(A, lost.id)).status).toBe("uncertain");
    expect(writes("PUT")).toBe(1);
  });
});
describe("daily cleanup", () => {
  it("purges legacy records and expired checkpoints while preserving resumable work", async () => {
    process.env.CRON_SECRET = "cron-secret";
    const old = new Date(Date.now() - 10 * 86400000);
    const row = async (status: string, expires: number, modern = true) =>
      (
        await create("app_operations", {
          user_id: A,
          status,
          ...(modern && { checkpoint_version: 1 }),
          expires_at: new Date(Date.now() + expires),
        })
      ).id;
    const running = await row("running", 86400000),
      stale = await row("running", -120_000),
      finished = await row("completed", 86400000, false);
    for (const id of [running, stale, finished])
      await ref("app_operations", id).update({ created_at: old });
    for (const collection of [
      "app_backups",
      "app_matches",
      "app_usage",
      "app_quota",
      "app_request_limits",
    ])
      await ref(collection, "expired").set({ user_id: A, expires_at: old });
    const response = await maintenance(
      new Request("http://localhost/api/maintenance", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ legacyActivityPurged: true });
    expect(await get("app_connections", connection)).not.toBeNull();
    const left = (
      await list("app_operations", [["user_id", "==", A]], 500)
    ).map((x) => x.id);
    expect(left).toContain(running);
    expect(left).not.toContain(stale);
    expect(left).not.toContain(finished);
    for (const collection of ["app_backups", "app_matches"])
      expect((await ref(collection, "expired").get()).exists).toBe(false);
  });
});
