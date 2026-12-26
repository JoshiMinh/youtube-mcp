import { getMigrations } from "better-auth/db/migration";
import { auth } from "../src/server/auth";
import { db } from "../src/server/db";
try {
  const migration = await getMigrations(auth().options);
  await migration.runMigrations();
  console.log("Auth migrations applied.");
} finally {
  await db().end();
}
