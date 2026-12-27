import { describe, it, expect, vi, beforeAll } from "vitest";
import { OAuth2Client } from "google-auth-library";
import { seal, unseal } from "../src/server/security";
import { accessToken, type Connection } from "../src/server/youtube";

const row: Record<string, any> = {};
vi.mock("../src/server/store", () => {
  const tx = {
    update: (_ref: unknown, data: object) => Object.assign(row, data),
  };
  // Like Firestore, one transaction sees the writes of the one before it.
  let last: Promise<unknown> = Promise.resolve();
  return {
    getOwned: async () => ({ ...row }),
    atomic: (run: (t: typeof tx) => Promise<unknown>) => {
      const next = last.then(() => run(tx));
      last = next.catch(() => {});
      return next;
    },
    ref: () => ({}),
  };
});

beforeAll(() => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.stubEnv("GOOGLE_CLIENT_ID", "client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
  vi.stubEnv("APP_URL", "http://localhost:3000");
});

describe("Google token renewal", () => {
  it("lets parallel calls renew an expired token", async () => {
    Object.assign(row, {
      id: "id",
      status: "active",
      access_token: seal("old"),
      refresh_token: seal("refresh"),
      expires_at: new Date(0),
    });
    vi.spyOn(OAuth2Client.prototype as any, "refreshToken").mockImplementation(
      async () => ({
        tokens: { access_token: "new", expiry_date: Date.now() + 3600000 },
        res: null,
      }),
    );
    await expect(
      Promise.all(
        [1, 2].map(() => accessToken("user", { ...row } as Connection)),
      ),
    ).resolves.toEqual(["new", "new"]);
    expect(unseal(row.refresh_token)).toBe("refresh");
  });
});
