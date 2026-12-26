import { db, transaction } from "./db";
import { limit } from "./config";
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
    userLimit = limit(
      bucket === "search" ? "USER_SEARCH_LIMIT" : "USER_GENERAL_LIMIT",
      bucket === "search" ? 5 : 1000,
    ),
    globalLimit = limit(
      bucket === "search" ? "PROJECT_SEARCH_LIMIT" : "PROJECT_GENERAL_LIMIT",
      bucket === "search" ? 90 : 9000,
    );
  await transaction(async (c) => {
    for (const [subject, cap] of [
      ["project", globalLimit],
      [`user:${userId}`, userLimit],
    ] as const) {
      await c.query(
        "INSERT INTO quota_buckets(subject,bucket,day,used) VALUES($1,$2,$3,0) ON CONFLICT DO NOTHING",
        [subject, bucket, day],
      );
      const r = await c.query(
        "UPDATE quota_buckets SET used=used+$4 WHERE subject=$1 AND bucket=$2 AND day=$3 AND used+$4<=$5 RETURNING used",
        [subject, bucket, day, cost, cap],
      );
      if (!r.rowCount)
        throw new AppError(
          "quota_exhausted",
          "The daily API allowance is exhausted. Resume after midnight Pacific Time.",
          429,
        );
    }
    await c.query(
      "INSERT INTO api_usage_events(user_id,method,bucket,cost) VALUES($1,$2,$3,$4)",
      [userId, method, bucket, cost],
    );
  });
}
export async function usage(userId: string) {
  return (
    await db().query(
      "SELECT bucket,used FROM quota_buckets WHERE subject=$1 AND day=$2",
      [`user:${userId}`, quotaDay()],
    )
  ).rows;
}
