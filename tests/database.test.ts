import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { readFile } from "node:fs/promises";
const { state } = vi.hoisted(() => ({ state: { db: null as any } }));
vi.mock("../src/server/db", () => ({
  db: () => state.db,
  transaction: async (fn: any) => state.db.transaction(fn),
  owned: async (userId: string, fn: any) =>
    state.db.transaction(async (c: any) => {
      await c.query("SELECT set_config('app.user_id',$1,true)", [userId]);
      return fn(c);
    }),
}));
import { reserve, usage } from "../src/server/quota";
import { operation, approve } from "../src/server/operations";
import { job, cancel } from "../src/server/jobs";
const A = "user-a",
  B = "user-b",
  connection = "11111111-1111-4111-8111-111111111111",
  op = "22222222-2222-4222-8222-222222222222",
  jobId = "33333333-3333-4333-8333-333333333333";
beforeAll(async () => {
  state.db = new PGlite();
  await state.db.exec(
    "CREATE TABLE \"user\"(id text PRIMARY KEY); INSERT INTO \"user\" VALUES('user-a'),('user-b');",
  );
  for (const f of ["001_application.sql", "002_maintenance.sql"])
    await state.db.exec(await readFile(`db/migrations/${f}`, "utf8"));
  await state.db.query(
    "INSERT INTO google_connections(id,user_id,channel_id,title,access_token,expires_at,scopes) VALUES($1,$2,'channel','Channel','encrypted',now()+interval '1 day',ARRAY['read'])",
    [connection, A],
  );
  await state.db.query(
    "INSERT INTO operations(id,user_id,connection_id,kind,parameters,snapshot,steps,digest) VALUES($1,$2,$3,'test','{}','[]','[]','digest')",
    [op, A, connection],
  );
  await state.db.query(
    "INSERT INTO jobs(id,user_id,operation_id,connection_id) VALUES($1,$2,$3,$4)",
    [jobId, A, op, connection],
  );
});
afterAll(async () => state.db.close());
describe("real PostgreSQL invariants", () => {
  it("isolates operation and job reads by owner", async () => {
    expect((await operation(A, op)).id).toBe(op);
    await expect(operation(B, op)).rejects.toThrow("does not exist");
    await expect(job(B, jobId)).rejects.toThrow("unavailable");
  });
  it("does not let a second user approve or cancel another user's work", async () => {
    await expect(approve(B, op)).rejects.toThrow();
    await expect(cancel(B, jobId)).rejects.toThrow();
    expect((await job(A, jobId)).status).toBe("paused");
  });
  it("blocks cross-owner foreign-key references", async () => {
    await expect(
      state.db.query(
        "INSERT INTO operations(user_id,connection_id,kind,parameters,steps,digest) VALUES($1,$2,'invalid','{}','[]','x')",
        [B, connection],
      ),
    ).rejects.toThrow();
  });
  it("atomically rolls back project consumption when the user limit is exceeded", async () => {
    process.env.USER_GENERAL_LIMIT = "50";
    process.env.PROJECT_GENERAL_LIMIT = "100";
    await reserve(A, "general", 50, "test.POST");
    await expect(reserve(A, "general", 50, "test.POST")).rejects.toThrow(
      "allowance",
    );
    expect((await usage(A))[0].used).toBe(50);
    const global = await state.db.query(
      "SELECT used FROM quota_buckets WHERE subject='project' AND bucket='general'",
    );
    expect(global.rows[0].used).toBe(50);
  });
  it("enforces the global quota across users", async () => {
    await reserve(B, "general", 50, "test.POST");
    await expect(reserve(B, "general", 1, "test.GET")).rejects.toThrow(
      "allowance",
    );
  });
  it("enforces row policies for a non-owner runtime role", async () => {
    await state.db.exec(
      "CREATE ROLE app_test; GRANT USAGE ON SCHEMA public TO app_test; GRANT SELECT ON google_connections,operations,jobs TO app_test;",
    );
    await state.db.transaction(async (c: any) => {
      await c.query("SET LOCAL ROLE app_test");
      await c.query("SELECT set_config('app.user_id',$1,true)", [B]);
      expect(
        (await c.query("SELECT id FROM google_connections")).rows,
      ).toHaveLength(0);
    });
  });
});
