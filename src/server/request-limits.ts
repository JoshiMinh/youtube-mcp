import { atomic, get, ref } from "./store";
import { digest } from "./security";
import { AppError } from "./errors";
export async function requestLimit(userId: string) {
  const minute = Math.floor(Date.now() / 60000),
    id = digest({ userId, minute });
  await atomic(async (tx) => {
    const old = await get("app_request_limits", id, tx);
    if ((old?.count || 0) >= 60)
      throw new AppError(
        "rate_limited",
        "Wait a minute before making more MCP requests.",
        429,
      );
    tx.set(ref("app_request_limits", id), {
      user_id: userId,
      minute,
      count: (old?.count || 0) + 1,
    });
  });
}
export async function limitedBody(request: Request, max = 262144) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > max) {
      await reader.cancel();
      throw new AppError(
        "request_too_large",
        "MCP requests are limited to 256 KiB.",
        413,
      );
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
