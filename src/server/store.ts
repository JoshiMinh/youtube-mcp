import {
  initializeApp,
  getApps,
  cert,
  applicationDefault,
} from "firebase-admin/app";
import {
  getFirestore,
  type Transaction,
  type DocumentReference,
  type Query,
} from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { AppError } from "./errors";
export function firestore() {
  const existing = getApps().find((app) => app.name === "youtube-mcp");
  // Settings can only be applied once, when the app is first created.
  if (existing) return getFirestore(existing);
  const app = initializeApp(
    {
      projectId: process.env.FIREBASE_PROJECT_ID,
      ...(!process.env.FIRESTORE_EMULATOR_HOST
        ? {
            credential: process.env.FIREBASE_SERVICE_ACCOUNT_JSON
              ? cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON))
              : applicationDefault(),
          }
        : {}),
    },
    "youtube-mcp",
  );
  const db = getFirestore(app);
  db.settings({ ignoreUndefinedProperties: true });
  return db;
}
let database: ReturnType<typeof getFirestore>;
export function store() {
  return (database ??= firestore());
}
export type RecordData = { id: string; [key: string]: any };
export function normalize(value: any): any {
  if (value === null || value === undefined || value instanceof Date)
    return value;
  if (typeof value.toDate === "function") return value.toDate();
  if (Array.isArray(value)) return value.map(normalize);
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, normalize(v)]),
    );
  return value;
}
export const ref = (collection: string, id: string) =>
  store().collection(collection).doc(id);
export async function get(
  collection: string,
  id: string,
  tx?: Transaction,
): Promise<RecordData | null> {
  const doc = tx
    ? await tx.get(ref(collection, id))
    : await ref(collection, id).get();
  return doc.exists ? { ...normalize(doc.data()), id: doc.id } : null;
}
export async function getOwned(
  collection: string,
  id: string,
  userId: string,
  tx?: Transaction,
) {
  const data = await get(collection, id, tx);
  if (!data || data.user_id !== userId)
    throw new AppError("not_found", "This resource is unavailable.", 404);
  return data;
}
export async function list(
  collection: string,
  filters: [string, FirebaseFirestore.WhereFilterOp, unknown][] = [],
  max = 500,
  tx?: Transaction,
): Promise<RecordData[]> {
  let query: Query = store().collection(collection);
  for (const [field, op, value] of filters)
    query = query.where(field, op, value);
  query = query.limit(max);
  const result = tx ? await tx.get(query) : await query.get();
  return result.docs.map((d) => ({ ...normalize(d.data()), id: d.id }));
}
export function listOwned(collection: string, userId: string, max = 500) {
  return list(collection, [["user_id", "==", userId]], max);
}
export async function create(
  collection: string,
  data: Record<string, any>,
  id: string = randomUUID(),
  tx?: Transaction,
) {
  const value = { ...data, id, created_at: data.created_at || new Date() };
  if (tx) tx.create(ref(collection, id), value);
  else await ref(collection, id).create(value);
  return value;
}
export async function update(
  collection: string,
  id: string,
  data: Record<string, any>,
  tx?: Transaction,
) {
  if (tx) tx.update(ref(collection, id), data);
  else await ref(collection, id).update(data);
}
export async function remove(collection: string, id: string, tx?: Transaction) {
  if (tx) tx.delete(ref(collection, id));
  else await ref(collection, id).delete();
}
export async function removeWhere(
  collection: string,
  filters: [string, FirebaseFirestore.WhereFilterOp, unknown][],
) {
  let total = 0;
  for (let page = 0; page < 20; page++) {
    const docs = await list(collection, filters, 400);
    if (!docs.length) break;
    const batch = store().batch();
    for (const doc of docs) batch.delete(ref(collection, doc.id));
    await batch.commit();
    total += docs.length;
  }
  return total;
}
export const atomic = <T>(fn: (tx: Transaction) => Promise<T>) =>
  store().runTransaction(fn);
