import { beforeAll, afterAll, it } from "vitest";
import {
  initializeTestEnvironment,
  assertFails,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
} from "firebase/firestore";
import { readFile } from "node:fs/promises";
let env: RulesTestEnvironment;
beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST)
    throw new Error("Firestore emulator required");
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(":");
  env = await initializeTestEnvironment({
    projectId: "demo-youtube-mcp-rules",
    firestore: {
      host,
      port: Number(port),
      rules: await readFile("firestore.rules", "utf8"),
    },
  });
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), "app_connections/private"), {
      user_id: "owner",
      token: "test-fixture",
    });
  });
});
afterAll(async () => env?.cleanup());
for (const user of [null, "owner", "other"]) {
  it(
    "denies every direct client read/write for " + (user || "anonymous"),
    async () => {
      const db = user
          ? env.authenticatedContext(user).firestore()
          : env.unauthenticatedContext().firestore(),
        record = doc(db, "app_connections/private");
      await assertFails(getDoc(record));
      await assertFails(getDocs(collection(db, "app_connections")));
      await assertFails(
        setDoc(doc(db, "app_connections/created"), { user_id: user }),
      );
      await assertFails(updateDoc(record, { user_id: "other" }));
      await assertFails(deleteDoc(record));
    },
  );
}
