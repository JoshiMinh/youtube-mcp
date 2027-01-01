// What the MCP endpoint lists, and what it still answers.
import { describe, it, expect, vi } from "vitest";
import { POST } from "../src/app/mcp/route";

vi.mock("../src/server/auth", () => ({
  mcpIdentity: async () => ({ userId: "u", scopes: ["youtube:read"] }),
  requireScope: () => {},
}));
vi.mock("../src/server/config", () => ({
  appUrl: () => "http://localhost:3000",
  configured: () => true,
}));
vi.mock("../src/server/request-limits", async (original) => ({
  ...(await original<object>()),
  requestLimit: async () => {},
}));
vi.mock("../src/server/store", () => ({
  getOwned: async () => ({
    id: "c",
    permissions: ["read"],
    scopes: ["youtube.readonly"],
    status: "active",
  }),
}));

async function rpc(method: string, params: object) {
  const response = await POST(
    new Request("http://localhost:3000/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  return (await response.json()).result;
}

describe("superseded tools", () => {
  it("are not listed", async () => {
    const names = (await rpc("tools/list", {})).tools.map((x: any) => x.name);
    expect(names).toContain("youtube_edit_playlist");
    expect(names).not.toContain("youtube_get_permissions");
    expect(names).not.toContain("youtube_remove_playlist_items");
  });
  it("still answer a call by name", async () => {
    const result = await rpc("tools/call", {
      name: "youtube_get_permissions",
      arguments: { connectionId: "11111111-1111-4111-8111-111111111111" },
    });
    expect(result.isError).not.toBe(true);
    expect(JSON.parse(result.content[0].text).scopes).toEqual([
      "youtube.readonly",
    ]);
  });
});

describe("server metadata", () => {
  it("advertises the YouTube logo during initialization", async () => {
    const result = await rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test", version: "1.0.0" },
    });
    expect(result.serverInfo).toMatchObject({
      title: "YouTube",
      websiteUrl: "http://localhost:3000",
      icons: [{ src: "http://localhost:3000/icon.svg", mimeType: "image/svg+xml" }],
    });
  });
});
