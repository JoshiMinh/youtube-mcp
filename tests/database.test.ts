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
import { operation, approve } from "../src/server/operations";
import { start, resume, job, cancel } from "../src/server/jobs";
import { requestLimit } from "../src/server/request-limits";
import { AppError } from "../src/server/errors";
vi.mock("../src/server/youtube", () => ({
  youtube: vi.fn(),
  playlistItems: vi.fn(),
  connection: vi.fn(),
}));
import { youtube } from "../src/server/youtube";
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
