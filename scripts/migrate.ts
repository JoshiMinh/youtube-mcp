import { readFile, readdir } from "node:fs/promises";
import { db, transaction } from "../src/server/db";
try {
  await db().query(
    "CREATE TABLE IF NOT EXISTS app_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())",
  );
  for (const file of (await readdir("db/migrations"))
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    await transaction(async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(763812)");
      if (
        (await c.query("SELECT 1 FROM app_migrations WHERE name=$1", [file]))
          .rowCount
      )
        return;
      await c.query(await readFile(`db/migrations/${file}`, "utf8"));
      await c.query("INSERT INTO app_migrations(name) VALUES($1)", [file]);
      console.log(`Applied ${file}`);
    });
  }
} finally {
  await db().end();
}
