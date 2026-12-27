import { describe, it, expect, beforeAll } from "vitest";
import { makeSignature } from "better-auth/crypto";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import {
  seal,
  unseal,
  sameOrigin,
  digest,
  toQuery,
} from "../src/server/security";
import {
  pinnedLookup,
  publicAddress,
  safeMetadataFetch,
} from "../src/server/metadata-fetch";
import { quotaDay } from "../src/server/quota";
import { expectedSnapshots } from "../src/server/jobs";
import { tools, executeTool } from "../src/server/tools";
beforeAll(() => {
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.APP_URL = "https://youtube.example";
});
describe("stored credentials", () => {
  it("uses unique authenticated ciphertext and detects tampering", () => {
    const a = seal("private-refresh-token"),
      b = seal("private-refresh-token");
    expect(a).not.toBe(b);
    expect(a).not.toContain("private-refresh-token");
    expect(unseal(a)).toBe("private-refresh-token");
    const parts = a.split(".");
    parts[2] = "A" + parts[2].slice(1);
    expect(() => unseal(parts.join("."))).toThrow();
  });
  it("rejects wrong encryption keys", () => {
    const token = seal("value");
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 8).toString("base64");
    expect(() => unseal(token)).toThrow();
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  });
});
describe("request and metadata boundaries", () => {
  it("rejects cross-origin dashboard mutations", () => {
    expect(() =>
      sameOrigin(
        new Request("https://youtube.example/api/jobs", {
          headers: { origin: "https://evil.example" },
        }),
      ),
    ).toThrow();
    expect(() =>
      sameOrigin(
        new Request("https://youtube.example/api/jobs", {
          headers: { origin: "https://youtube.example" },
        }),
      ),
    ).not.toThrow();
  });
  it.each([
    "127.0.0.1",
    "10.0.0.1",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "198.18.0.1",
    "203.0.113.1",
    "::1",
    "::ffff:127.0.0.1",
  ])("blocks special-use metadata address %s", (ip) =>
    expect(publicAddress(ip)).toBe(false),
  );
  it("allows public IPv4", () => expect(publicAddress("8.8.8.8")).toBe(true));
  it("answers both forms of Node's lookup with the pinned address", () => {
    const answers: unknown[] = [];
    const lookup = pinnedLookup("8.8.8.8");
    for (const all of [true, false])
      lookup("example.com", { all }, (_error, address, family) =>
        answers.push([address, family]),
      );
    expect(answers).toEqual([
      [[{ address: "8.8.8.8", family: 4 }], undefined],
      ["8.8.8.8", 4],
    ]);
  });
  it("keeps a signed consent request valid through page search params", async () => {
    // Already in the canonical (name, then value) order that gets signed.
    const request = new URLSearchParams([
      ["ba_param", "ba_param"],
      ["ba_param", "client_id"],
      ["ba_param", "exp"],
      ["client_id", "client"],
      ["exp", String(Math.floor(Date.now() / 1000) + 600)],
    ]);
    const signature = await makeSignature(request.toString(), "test-secret");
    // What Next.js hands a page: repeated names become arrays.
    const page = {
      ba_param: request.getAll("ba_param"),
      client_id: "client",
      exp: request.get("exp")!,
      sig: signature,
    };
    expect(
      await verifyOAuthQueryParams(toQuery(page).toString(), "test-secret"),
    ).toBe(true);
  });
  it("rejects metadata URLs with insecure schemes or credentials", async () => {
    await expect(
      safeMetadataFetch("http://example.com/meta"),
    ).rejects.toThrow();
    await expect(
      safeMetadataFetch("https://user:pass@example.com/meta"),
    ).rejects.toThrow();
  });
});
describe("quota calendar", () => {
  it("resets at Pacific midnight in standard and daylight time", () => {
    expect(quotaDay(new Date("2026-12-26T07:59:59Z"))).toBe("2026-12-25");
    expect(quotaDay(new Date("2026-12-26T08:00:00Z"))).toBe("2026-12-26");
    expect(quotaDay(new Date("2026-07-01T06:59:59Z"))).toBe("2026-06-30");
  });
});
describe("job reconciliation", () => {
  it("predicts reorder, deletion, and insertion without absorbing concurrent edits", () => {
    const initial = [{ playlistId: "p", ids: ["a", "b", "c"] }];
    const steps = [
      {
        path: "playlistItems",
        method: "PUT" as const,
        params: {},
        body: { id: "c", snippet: { playlistId: "p", position: 0 } },
      },
      { path: "playlistItems", method: "DELETE" as const, params: { id: "a" } },
      {
        path: "playlistItems",
        method: "POST" as const,
        params: {},
        body: { snippet: { playlistId: "p" } },
      },
    ];
    expect(expectedSnapshots(initial, steps, [{}, {}, { id: "d" }])).toEqual([
      { playlistId: "p", ids: ["c", "b", "d"] },
    ]);
    expect(initial[0].ids).toEqual(["a", "b", "c"]);
  });
  it("tracks newly created private merge targets", () => {
    expect(
      expectedSnapshots(
        [],
        [
          { path: "playlists", method: "POST", params: {} },
          {
            path: "playlistItems",
            method: "POST",
            params: {},
            body: { snippet: { playlistId: "$newPlaylist" } },
          },
        ],
        [{ id: "target" }, { id: "entry" }],
      ),
    ).toEqual([{ playlistId: "target", ids: ["entry"] }]);
  });
});
describe("tool contract", () => {
  it("has unique names, descriptions, and constrained schemas", () => {
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
    expect(tools.length).toBeGreaterThanOrEqual(30);
    for (const t of tools) {
      expect(t.description.length).toBeGreaterThan(30);
      expect(t.scope).toBeTruthy();
    }
  });
  it("denies writes to a read-only connector before database access", async () => {
    await expect(
      executeTool(
        "youtube_delete_playlist",
        {},
        { userId: "user-a", scopes: ["youtube:read"] },
      ),
    ).rejects.toThrow("youtube:write");
  });
  it("rejects malformed IDs and out-of-range pagination", () => {
    const t = tools.find((x) => x.name === "youtube_get_playlist_items")!;
    expect(
      t.input.safeParse({
        connectionId: "not-a-uuid",
        playlistId: "p",
        maxResults: 10000,
      }).success,
    ).toBe(false);
  });
});
