import { atomic, get, ref, list } from "./store";
import { limit } from "./config";
import { digest } from "./security";
import { randomUUID } from "node:crypto";
import { AppError } from "./errors";
export type Bucket = "search" | "general";
export function quotaDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
export async function reserve(
  userId: string,
  bucket: Bucket,
  cost: number,
  method: string,
) {
  const day = quotaDay(),
    eventId = randomUUID();
  const subjects = [
    {
      subject: "project",
      cap: limit(
        bucket === "search" ? "PROJECT_SEARCH_LIMIT" : "PROJECT_GENERAL_LIMIT",
        bucket === "search" ? 90 : 9000,
      ),
    },
    {
      subject: "user:" + userId,
      cap: limit(
        bucket === "search" ? "USER_SEARCH_LIMIT" : "USER_GENERAL_LIMIT",
        bucket === "search" ? 5 : 1000,
      ),
    },
  ];
  await atomic(async (tx) => {
    const rows = [];
    for (const subject of subjects) {
      const id = digest({ subject: subject.subject, bucket, day });
      const data = await get("app_quota", id, tx);
      rows.push({ ...subject, id, used: Number(data?.used || 0) });
    }
    for (const row of rows)
      if (row.used + cost > row.cap)
        throw new AppError(
          "quota_exhausted",
          "The daily API allowance is exhausted. Resume after midnight Pacific Time.",
          429,
        );
    for (const row of rows)
      tx.set(ref("app_quota", row.id), {
        id: row.id,
        subject: row.subject,
        user_id: row.subject === "project" ? null : userId,
        bucket,
        day,
        used: row.used + cost,
        created_at: new Date(),
      });
    tx.create(ref("app_usage", eventId), {
      id: eventId,
      user_id: userId,
      method,
      bucket,
      cost,
      created_at: new Date(),
    });
  });
}
export async function usage(userId: string) {
  return (await list("app_quota", [["user_id", "==", userId]], 100))
    .filter((x) => x.day === quotaDay())
    .map(({ bucket, used }) => ({ bucket, used }));
}
