// The YouTube write requests that tools and playlist plans are made of. Key
// order is part of a step: idempotency digests are taken over its JSON.
import type { Step } from "./operations";

export const send = (
  method: "POST" | "PUT",
  path: string,
  body: Record<string, any>,
  part = "snippet",
): Step => ({ path, method, params: { part }, body });

export const remove = (path: string, id: unknown): Step => ({
  path,
  method: "DELETE",
  params: { id },
});

export const video = (videoId: string) => ({ kind: "youtube#video", videoId });
