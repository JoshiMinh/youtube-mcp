import { FieldPath } from "firebase-admin/firestore";
import { get, ref, store } from "./store";

const collections = [
  "app_operations",
  "app_jobs",
  "app_job_steps",
  "app_direct_requests",
  "app_backups",
  "app_matches",
  "app_usage",
  "app_quota",
  "app_request_limits",
] as const;

const checkpointCollections = new Set<string>(collections.slice(0, 4));

// Scan in bounded pages so maintenance can resume after a timeout.
export async function purgeLegacyActivity() {
  const progress = ref("app_maintenance", "mcp-history-v1");
  const saved = await get("app_maintenance", progress.id);
  if (saved?.done) return true;
  let index = Number(saved?.collection_index || 0);
  let after: string | undefined = saved?.after || undefined;
  const pageSize = 350;
  for (let page = 0; page < 12 && index < collections.length; page++) {
    const name = collections[index];
    const ordered = store().collection(name).orderBy(FieldPath.documentId());
    const docs = await (after ? ordered.startAfter(after) : ordered)
      .limit(pageSize)
      .get();
    const batch = store().batch();
    for (const doc of docs.docs)
      if (
        !checkpointCollections.has(name) ||
        doc.get("checkpoint_version") !== 1
      )
        batch.delete(doc.ref);
    const last = docs.docs.at(-1);
    if (docs.size === pageSize && last) after = last.id;
    else {
      index++;
      after = undefined;
    }
    batch.set(progress, {
      collection_index: index,
      after: after ?? null,
      done: index === collections.length,
    });
    await batch.commit();
  }
  const done = index === collections.length;
  if (done) console.info("Legacy MCP activity purge complete.");
  return done;
}
