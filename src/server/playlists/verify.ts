// Reads YouTube back: to confirm what a finished job did, and to find out
// whether a write whose response was lost took effect.
import { youtube } from "../youtube";
import { AppError } from "../errors";
import type { Step, Snapshot } from "../operations";
import type { Results } from "../steps";
import { loadItems } from "./items";

export type Verification = {
  // unconfirmed: YouTube shows something else, which may be only a delay.
  status: "verified" | "unconfirmed" | "unchecked";
  checkedAt: Date;
  differences: string[];
};

const rated = async (
  userId: string,
  connectionId: string,
  ids: string[],
): Promise<Map<string, string>> => {
  const found = new Map<string, string>();
  for (let at = 0; at < ids.length; at += 50) {
    const data = await youtube(userId, connectionId, "videos/getRating", {
      id: ids.slice(at, at + 50).join(","),
    });
    for (const x of data.items || []) found.set(x.videoId, x.rating);
  }
  return found;
};

const exists = async (
  userId: string,
  connectionId: string,
  playlistId: unknown,
) =>
  !!(
    await youtube(userId, connectionId, "playlists", {
      id: playlistId,
      part: "snippet",
    })
  ).items?.length;

export async function verifyChanges(
  userId: string,
  connectionId: string,
  steps: Step[],
  expected: Snapshot[],
  results: Results,
): Promise<Verification> {
  const differences: string[] = [];
  let checked = false;
  try {
    const done = steps.filter((_, i) => results[i]);
    const deleted = new Set(
      done
        .filter((s) => s.path === "playlists" && s.method === "DELETE")
        .map((s) => String(s.params.id)),
    );
    for (const id of deleted) {
      checked = true;
      if (await exists(userId, connectionId, id))
        differences.push(`Playlist ${id} still exists`);
    }
    // The video each inserted item should hold.
    const inserted = new Map(
      steps.flatMap((s, i) =>
        s.path === "playlistItems" && s.method === "POST" && results[i]
          ? [[results[i]!.id, s.body!.snippet.resourceId.videoId] as const]
          : [],
      ),
    );
    if (done.some((s) => s.path === "playlistItems"))
      for (const { playlistId, ids } of expected) {
        if (deleted.has(playlistId)) continue;
        checked = true;
        const items = await loadItems(userId, connectionId, playlistId);
        const wrong = items.filter(
          (x) => inserted.has(x.id) && inserted.get(x.id) !== x.videoId,
        );
        if (items.length !== ids.length)
          differences.push(
            `Playlist ${playlistId}: expected ${ids.length} items, found ${items.length}`,
          );
        else if (items.some((x, i) => x.id !== ids[i]))
          differences.push(
            `Playlist ${playlistId}: the order is not the expected one`,
          );
        if (wrong.length)
          differences.push(
            `Playlist ${playlistId}: ${wrong.length} added items hold another video`,
          );
      }
    const ratings = done.filter((s) => s.path === "videos/rate");
    if (ratings.length) {
      checked = true;
      const now = await rated(
        userId,
        connectionId,
        ratings.map((s) => String(s.params.id)),
      );
      const off = ratings.filter(
        (s) => now.get(String(s.params.id)) !== s.params.rating,
      );
      if (off.length)
        differences.push(`${off.length} ratings are not the expected one`);
    }
  } catch (error) {
    // The changes are made either way; only the check is missing.
    return {
      status: "unchecked",
      checkedAt: new Date(),
      differences: [
        error instanceof AppError ? error.message : "The check could not run.",
      ],
    };
  }
  return {
    status: !checked
      ? "unchecked"
      : differences.length
        ? "unconfirmed"
        : "verified",
    checkedAt: new Date(),
    differences,
  };
}

export type Outcome =
  | { state: "applied"; result: Record<string, any> }
  // repeatable: sending it again cannot do harm.
  | { state: "not_applied"; repeatable: boolean }
  | { state: "unknown" };

const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

// What became of one write. `before` is what the playlists held without it.
export async function inspectStep(
  userId: string,
  connectionId: string,
  step: Step,
  before: Snapshot[],
): Promise<Outcome> {
  if (step.path === "videos/rate") {
    const id = String(step.params.id);
    const now = await rated(userId, connectionId, [id]);
    return now.get(id) === step.params.rating
      ? { state: "applied", result: {} }
      : { state: "not_applied", repeatable: true };
  }
  if (step.path === "playlists" && step.method === "DELETE")
    return (await exists(userId, connectionId, step.params.id))
      ? { state: "not_applied", repeatable: true }
      : { state: "applied", result: {} };
  if (step.path !== "playlistItems") return { state: "unknown" };

  const itemId = String(
    step.method === "DELETE" ? step.params.id : step.body?.id,
  );
  const playlist = before.find((x) =>
    step.method === "DELETE"
      ? x.ids.includes(itemId)
      : x.playlistId === step.body!.snippet.playlistId,
  );
  if (!playlist) return { state: "unknown" };
  const items = await loadItems(userId, connectionId, playlist.playlistId);
  const ids = items.map((x) => x.id);
  const repeatable = step.method !== "POST";
  const position: number | undefined = step.body?.snippet?.position;

  if (step.method === "DELETE") {
    if (
      same(
        ids,
        playlist.ids.filter((x) => x !== itemId),
      )
    )
      return { state: "applied", result: {} };
  } else if (step.method === "PUT") {
    const moved = playlist.ids.filter((x) => x !== itemId);
    moved.splice(position ?? moved.length, 0, itemId);
    if (same(ids, moved)) return { state: "applied", result: { id: itemId } };
  } else {
    const added = items.filter((x) => !playlist.ids.includes(x.id));
    if (
      added.length === 1 &&
      added[0].videoId === step.body!.snippet.resourceId.videoId &&
      ids.indexOf(added[0].id) === (position ?? playlist.ids.length) &&
      same(
        ids.filter((x) => x !== added[0].id),
        playlist.ids,
      )
    )
      return { state: "applied", result: { id: added[0].id } };
  }
  return same(ids, playlist.ids)
    ? { state: "not_applied", repeatable }
    : { state: "unknown" };
}
