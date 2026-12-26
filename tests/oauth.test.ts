import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { getMigrations } from "better-auth/db/migration";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const { state } = vi.hoisted(() => ({
  state: { pool: null as any, pg: null as any },
}));
vi.mock("../src/server/db", () => ({ db: () => state.pool, owned:async(userId:string,fn:any)=>{await state.pool.query("SELECT set_config('app.user_id',$1,false)",[userId]);return fn(state.pool);} }));
import { auth, mcpIdentity } from "../src/server/auth";
import { POST } from "../src/app/mcp/route";
let cookie = "",
  clientId = "",
  oauthQuery = "",
  code = "",
  accessToken = "";
const verifier = "a".repeat(64),
  origin = "http://localhost:3101",
  callback = "https://client.example/callback";
beforeAll(async () => {
  process.env.APP_URL = origin;
  process.env.BETTER_AUTH_SECRET =
    "test-auth-secret-that-is-long-and-not-a-real-credential";
  process.env.GOOGLE_CLIENT_ID = "test.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "test-only";
  process.env.PILOT_EMAILS = "pilot@example.com";
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.OPERATOR_EMAIL = "operator@example.com";
  process.env.DATABASE_URL = "postgresql://localhost/test-only";
  state.pg = new PGlite();
  const client = {
    query: async (sql: any, args?: unknown[]) => {
      const text = typeof sql === "string" ? sql : sql.text;
      const r = await state.pg.query(text, args || sql.values);
      return {
        ...r,
        rowCount: /^\s*(select|with)/i.test(text)
          ? r.rows.length
          : (r.affectedRows ?? r.rows.length),
      };
    },
    release: () => {},
    on: () => {},
  };
  state.pool = { ...client, connect: async () => client, end: async () => {} };
  const migration = await getMigrations(auth().options);
  await migration.runMigrations();
  for (const file of ["001_application.sql", "002_maintenance.sql"])
    await state.pg.exec(await readFile(`db/migrations/${file}`, "utf8"));
  const context = await auth().$context;
  const user = await context.internalAdapter.createUser(
    { name: "Pilot", email: "pilot@example.com", emailVerified: true },
    { method: "oauth", oauth: { providerId: "google" } },
  );
  const session = await context.internalAdapter.createSession(user.id, false);
  // Cookie creation uses the installed library's signed-cookie implementation.
  const { createHMAC } = await import("@better-auth/utils/hmac");
  const sig = await createHMAC("SHA-256", "base64").sign(
    process.env.BETTER_AUTH_SECRET!,
    session!.token,
  );
  cookie = `better-auth.session_token=${encodeURIComponent(`${session!.token}.${sig}`)}`;
});
afterAll(async () => state.pg?.close());
it("publishes accurate OAuth discovery and requires S256", async () => {
  const r = await auth().handler(
    new Request(`${origin}/api/auth/.well-known/oauth-authorization-server`),
  );
  const data = await r.json();
  expect(r.status).toBe(200);
  expect(data.code_challenge_methods_supported).toContain("S256");
  expect(data.registration_endpoint).toContain("oauth2/register");
});
it("registers a public MCP client", async () => {
  const r = await auth().handler(
    new Request(`${origin}/api/auth/oauth2/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Test MCP Client",
        redirect_uris: [callback],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      }),
    }),
  );
  const data = await r.json();
  expect(r.status, JSON.stringify(data)).toBeLessThan(300);
  clientId = data.client_id;
  expect(clientId).toBeTruthy();
});
it("rejects an authorization request without PKCE", async () => {
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callback,
    response_type: "code",
    scope: "youtube:read",
    resource: `${origin}/mcp`,
  });
  const r = await auth().handler(
    new Request(`${origin}/api/auth/oauth2/authorize?${query}`, {
      headers: { cookie },
    }),
  );
  expect(r.status).toBeGreaterThanOrEqual(300);
  expect(r.headers.get("location") || (await r.text())).toMatch(
    /error|invalid|pkce/i,
  );
});
it("creates a signed consent request bound to the MCP resource", async () => {
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callback,
    response_type: "code",
    scope: "youtube:read offline_access",
    resource: `${origin}/mcp`,
    state: "test-state",
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  const r = await auth().handler(
    new Request(`${origin}/api/auth/oauth2/authorize?${query}`, {
      headers: { cookie },
    }),
  );
  expect(r.status).toBe(302);
  const location = new URL(r.headers.get("location")!, origin);
  expect(location.pathname, location.toString()).toBe("/consent");
  oauthQuery =
    location.searchParams.get("oauth_query") ||
    location.searchParams.toString();
  expect(oauthQuery).toContain("sig=");
});
it("exchanges one approved code for an audience-bound token", async () => {
  const consent = await auth().api.oauth2Consent({
    headers: new Headers({ cookie, origin }),
    body: { accept: true, oauth_query: oauthQuery },
  });
  const url = new URL(
    "url" in consent ? consent.url : String((consent as any).redirect_uri),
  );
  code = url.searchParams.get("code")!;
  expect(code).toBeTruthy();
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: clientId,
    code,
    redirect_uri: callback,
    code_verifier: verifier,
    resource: `${origin}/mcp`,
  });
  const r = await auth().handler(
    new Request(`${origin}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }),
  );
  const data = await r.json();
  expect(r.status, JSON.stringify(data)).toBe(200);
  accessToken = data.access_token;
  expect(accessToken).toBeTruthy();
  expect(data.refresh_token).toBeTruthy();
  const identity = await mcpIdentity(
    new Request(`${origin}/mcp`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  );
  expect(identity.scopes).toContain("youtube:read");
  expect(identity.clientId).toBe(clientId);
});
it("rejects replaying an authorization code", async () => {
  const r = await auth().handler(
    new Request(`${origin}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        code,
        redirect_uri: callback,
        code_verifier: verifier,
        resource: `${origin}/mcp`,
      }),
    }),
  );
  expect(r.status).toBe(400);
});
it("serves stateless MCP initialization, discovery, and a read tool", async () => {
  for (const [method, params] of [
    ["initialize", {protocolVersion:"2025-03-26", capabilities:{}, clientInfo:{name:"integration-test",version:"1"}}],
    ["tools/list", {}],
    ["tools/call", {name:"youtube_get_connection_status",arguments:{}}]
  ] as const) {
    const response=await POST(new Request(`${origin}/mcp`, {method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})}));
    const result=await response.json();expect(response.status,JSON.stringify(result)).toBe(200);expect(result.error).toBeUndefined();
    if(method==="tools/list") expect(result.result.tools.length).toBeGreaterThanOrEqual(30);
    if(method==="tools/call") expect(result.result.isError,JSON.stringify(result)).not.toBe(true);
  }
});
it("observes removed consent immediately", async () => {
  await state.pg.query('DELETE FROM "oauthConsent"');
  await expect(
    mcpIdentity(
      new Request(`${origin}/mcp`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      }),
    ),
  ).rejects.toThrow("revoked");
});
