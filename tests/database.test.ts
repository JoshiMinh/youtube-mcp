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
import { reserve, usage, quotaDay } from "../src/server/quota";
import { digest } from "../src/server/security";
import { operation, approve, propose } from "../src/server/operations";
import { planEdit } from "../src/server/playlists/plans";
import { listBackups, getBackup } from "../src/server/playlists/backups";
import { start, resume, job, cancel, verify } from "../src/server/jobs";
import { requestLimit } from "../src/server/request-limits";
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
      status: "pending",
      expires_at: new Date(Date.now() + 86400000),
    })
  ).id;
}
describe("Firestore ownership and atomic quotas", () => {
  it("isolates records by owner", async () => {
    const id = await newOperation();
    expect((await operation(A, id)).id).toBe(id);
    await expect(operation(B, id)).rejects.toThrow("unavailable");
    await expect(getOwned("app_connections", connection, B)).rejects.toThrow(
      "unavailable",
    );
  });
  it("rejects another user's approval", async () => {
    const id = await newOperation();
    await expect(approve(B, id)).rejects.toThrow();
    expect((await operation(A, id)).status).toBe("pending");
  });
  it("rolls back project consumption when a personal limit is exceeded", async () => {
    process.env.USER_GENERAL_LIMIT = "50";
    process.env.PROJECT_GENERAL_LIMIT = "100";
    await reserve(A, "general", 50, "test.POST");
    await expect(reserve(A, "general", 50, "test.POST")).rejects.toThrow(
      "allowance",
    );
    expect((await usage(A))[0].used).toBe(50);
    expect(
      (await list("app_quota", [["subject", "==", "project"]]))[0].used,
    ).toBe(50);
  });
  it("enforces global limits across users", async () => {
    await reserve(B, "general", 50, "test.POST");
    await expect(reserve(B, "general", 1, "test.GET")).rejects.toThrow(
      "allowance",
    );
  });
  it("serializes simultaneous quota reservations", async () => {
    process.env.USER_SEARCH_LIMIT = "1";
    process.env.PROJECT_SEARCH_LIMIT = "10";
    const result = await Promise.allSettled([
      reserve(A, "search", 1, "search.GET"),
      reserve(A, "search", 1, "search.GET"),
    ]);
    expect(result.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((await usage(A)).find((x) => x.bucket === "search")?.used).toBe(1);
  });
});
describe("Firestore approvals and fenced jobs", () => {
  it("does not dispatch before approval and consumes approval once", async () => {
    const id = await newOperation();
    vi.mocked(youtube).mockReset().mockResolvedValue({});
    await expect(start(A, id)).rejects.toThrow("Approve");
    expect(youtube).not.toHaveBeenCalled();
    await approve(A, id);
    const first = await start(A, id);
    expect(first.status).toBe("completed");
    expect(first.cursor).toBe(1);
    const second = await start(A, id);
    expect(second.id).toBe(first.id);
    expect(youtube).toHaveBeenCalledTimes(1);
    await expect(job(B, first.id)).rejects.toThrow();
    await expect(cancel(B, first.id)).rejects.toThrow();
  });
  it("pauses at quota exhaustion and resumes undispatched work", async () => {
    const id = await newOperation();
    await approve(A, id);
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
    await approve(A, id);
    vi.mocked(youtube)
      .mockReset()
      .mockRejectedValue(new AppError("write_uncertain", "Lost response", 503));
    const uncertain = await start(A, id);
    expect(uncertain.status).toBe("uncertain");
    await resume(A, uncertain.id);
    expect(youtube).toHaveBeenCalledTimes(1);
  });
  it("uses a shared per-minute request limit", async () => {
    const minute = Math.floor(Date.now() / 60000),
      id = digest({ userId: A, minute });
    await ref("app_request_limits", id).set({ user_id: A, minute, count: 59 });
    await requestLimit(A);
    await expect(requestLimit(A)).rejects.toThrow("Wait a minute");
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
  beforeAll(() => {
    process.env.USER_GENERAL_LIMIT = "1000";
  });
  it("returns the same preview for a retried request", async () => {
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
  it("places videos correctly, skips a rejected one and keeps a backup", async () => {
    const videos = fakePlaylist(["a", "b", "c", "d"], ["gone"]);
    const { operationId } = await edit([
      { type: "replace", itemId: "item-b", videoId: "gone" },
      { type: "insert", videoIds: ["x"], afterItemId: "item-c" },
      { type: "move", itemIds: ["item-d"], toIndex: 0 },
    ]);
    await approve(A, operationId);
    const paused = await start(A, operationId);
    expect(paused).toMatchObject({ status: "paused" });
    expect(paused.error).toBe("video_not_found");
    const done = await resume(A, operationId, { skipFailed: true });
    // The rejected insert and the removal that depended on it.
    expect(done).toMatchObject({
      status: "completed",
      skipped: 2,
      remaining: 0,
    });
    expect(videos()).toEqual(["d", "a", "b", "c", "x"]);
    const [backup] = await listBackups(A);
    expect(backup).toMatchObject({ playlistId: "mix", count: 4 });
    expect(
      (await getBackup(A, backup.backupId)).items.map((x) => x.videoId),
    ).toEqual(["a", "b", "c", "d"]);
    await expect(getBackup(B, backup.backupId)).rejects.toThrow("unavailable");
  });
  it("keeps a started job resumable for 30 days", async () => {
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
    await approve(A, operationId);
    const first = await start(A, operationId);
    expect(first).toMatchObject({ status: "paused", remaining: 5 });
    const days =
      (new Date((await operation(A, operationId)).expires_at).getTime() -
        Date.now()) /
      86400000;
    expect(days).toBeGreaterThan(29);
    expect((await resume(A, operationId)).status).toBe("completed");
  });
  it("refuses a change too large to finish in 30 days", async () => {
    fakePlaylist([]);
    const steps = Array.from({ length: 700 }, () => ({
      path: "videos/rate",
      method: "POST" as const,
      params: {},
    }));
    await expect(
      propose(A, connection, "set_video_rating", {}, steps),
    ).rejects.toThrow("Split it");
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
  await approve(A, operationId);
  return start(A, operationId);
}
const move = { type: "move", itemIds: ["item-c"], toIndex: 0 };
const insert = { type: "insert", videoIds: ["x"], toIndex: 1 };

describe("Firestore verification and lost responses", () => {
  it("records whether YouTube shows the changes, and checks again", async () => {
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
    expect(done.verification.differences).toEqual([
      "Playlist mix: the order is not the expected one",
    ]);
    await serve(A, connection, "playlistItems", {}, "PUT", {
      id: "item-c",
      snippet: { position: 0, resourceId: { videoId: "c" } },
    });
    expect((await verify(A, done.id)).verification.status).toBe("verified");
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
  it("sends a lost insert again only after waiting", async () => {
    const videos = fakePlaylist(["a", "b"]);
    loseNextWrite(false);
    const lost = await run([insert]);
    expect((await resume(A, lost.id)).status).toBe("uncertain");
    expect(writes("POST")).toBe(1);
    await update("app_job_steps", `${lost.id}_0`, {
      created_at: new Date(Date.now() - 11 * 60000),
    });
    expect((await resume(A, lost.id)).status).toBe("completed");
    expect(videos()).toEqual(["a", "x", "b"]);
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
  it("keeps running jobs and drops what has expired", async () => {
    process.env.CRON_SECRET = "cron-secret";
    const old = new Date(Date.now() - 10 * 86400000);
    const row = async (status: string, expires: number) =>
      (
        await create("app_operations", {
          user_id: A,
          status,
          expires_at: new Date(Date.now() + expires),
        })
      ).id;
    const running = await row("running", 86400000),
      stale = await row("running", -1),
      finished = await row("completed", 86400000);
    for (const id of [running, stale, finished])
      await ref("app_operations", id).update({ created_at: old });
    for (const collection of ["app_backups", "app_matches"])
      await ref(collection, "expired").set({ user_id: A, expires_at: old });
    const response = await maintenance(
      new Request("http://localhost/api/maintenance", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );
    expect(response.status).toBe(200);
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
