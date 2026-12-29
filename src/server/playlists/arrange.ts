// Pure playlist arithmetic: what a playlist should hold, and the fewest writes
// that get it there.
import type { Step } from "../operations";
import { insertItem, moveItem, remove, stepRef } from "../steps";
import { describeSong, songKey } from "../music";
import { AppError } from "../errors";

export type Item = {
  // The playlist item ID, not the video ID.
  id: string;
  videoId: string;
  title: string;
  channel: string;
  addedAt: string;
  publishedAt: string;
  unavailable: boolean;
  duration?: number;
  views?: number;
  likes?: number;
  // The videos.list resource, when details were loaded.
  video?: Record<string, any>;
};

// One place in the finished playlist: an item it has, or a video to add.
export type Entry =
  | { itemId: string }
  | { videoId: string; title?: string; replaces?: string; note?: string };

type Spot = {
  toIndex?: number;
  beforeItemId?: string;
  afterItemId?: string;
};
export type Operation =
  | ({ type: "move"; itemIds: string[] } & Spot)
  | ({ type: "insert"; videoIds: string[] } & Spot)
  | { type: "remove"; itemIds: string[] }
  | { type: "replace"; itemId: string; videoId: string };

const notThere = () =>
  new AppError(
    "wrong_playlist",
    "Each item must belong to the specified playlist, once.",
  );

function indexOfItem(list: Entry[], itemId: string) {
  const at = list.findIndex((e) => "itemId" in e && e.itemId === itemId);
  if (at < 0) throw notThere();
  return at;
}

function spot(list: Entry[], { toIndex, beforeItemId, afterItemId }: Spot) {
  const given = [toIndex, beforeItemId, afterItemId].filter(
    (x) => x !== undefined,
  );
  if (given.length > 1)
    throw new AppError(
      "invalid_position",
      "Give only one of toIndex, beforeItemId or afterItemId.",
    );
  if (beforeItemId !== undefined) return indexOfItem(list, beforeItemId);
  if (afterItemId !== undefined) return indexOfItem(list, afterItemId) + 1;
  return Math.min(toIndex ?? list.length, list.length);
}

export function applyOperations(current: Item[], operations: Operation[]) {
  const list: Entry[] = current.map((item) => ({ itemId: item.id }));
  for (const op of operations) {
    if (op.type === "remove")
      for (const id of op.itemIds) list.splice(indexOfItem(list, id), 1);
    else if (op.type === "move") {
      const moved = op.itemIds.map(
        (id) => list.splice(indexOfItem(list, id), 1)[0],
      );
      list.splice(spot(list, op), 0, ...moved);
    } else if (op.type === "insert")
      list.splice(
        spot(list, op),
        0,
        ...op.videoIds.map((videoId) => ({ videoId })),
      );
    else {
      const at = indexOfItem(list, op.itemId);
      if (current.find((x) => x.id === op.itemId)?.videoId !== op.videoId)
        list[at] = { videoId: op.videoId, replaces: op.itemId };
    }
  }
  return list;
}

// The listed items take, in the listed order, the places those items hold now.
export function reorder(current: Item[], order: string[]): Entry[] {
  const listed = new Set(order);
  const known = new Set(current.map((x) => x.id));
  if (listed.size !== order.length || order.some((id) => !known.has(id)))
    throw notThere();
  let next = 0;
  return current.map((item) => ({
    itemId: listed.has(item.id) ? order[next++] : item.id,
  }));
}

// Which entries of `values` form the heaviest increasing run.
function heaviestIncreasing(values: number[], weights: number[]) {
  const total: number[] = [],
    previous: number[] = [];
  let best = -1;
  for (let i = 0; i < values.length; i++) {
    total[i] = weights[i];
    previous[i] = -1;
    for (let j = 0; j < i; j++)
      if (values[j] < values[i] && total[j] + weights[i] > total[i]) {
        total[i] = total[j] + weights[i];
        previous[i] = j;
      }
    if (best < 0 || total[i] > total[best]) best = i;
  }
  const run = new Set<number>();
  for (let i = best; i >= 0; i = previous[i]) run.add(i);
  return run;
}

const named = (title: string | undefined, fallback: string) =>
  `“${title || fallback}”`;

// Appends to `steps` the writes that turn `current` into `target`: inserts and
// the fewest moves in playlist order, then deletions, so nothing is lost if a
// job stops part of the way.
export function arrange(
  playlistId: string,
  current: Item[],
  target: Entry[],
  steps: Step[] = [],
) {
  const byId = new Map(
    current.map((item, index) => [item.id, { item, index }]),
  );
  const kept = target.flatMap((e) => ("itemId" in e ? [e.itemId] : []));
  if (new Set(kept).size !== kept.length || kept.some((id) => !byId.has(id)))
    throw notThere();
  const run = heaviestIncreasing(
    kept.map((id) => byId.get(id)!.index),
    // Heavy enough that an unavailable video always stays where it is.
    kept.map((id) => (byId.get(id)!.item.unavailable ? current.length + 1 : 1)),
  );
  const stays = new Set(kept.filter((_, i) => run.has(i)));
  if (kept.some((id) => byId.get(id)!.item.unavailable && !stays.has(id)))
    throw new AppError(
      "unavailable_item",
      "Unavailable videos cannot be moved. Remove them first.",
    );
  const lastKept = target.reduce(
    (last, e, i) => ("itemId" in e ? i : last),
    -1,
  );
  const summary: string[] = [];
  // Which step adds each new entry.
  const added = new Map<Entry, number>();
  let previous: string | null = null;
  target.forEach((entry, position) => {
    if ("itemId" in entry) {
      const { item, index } = byId.get(entry.itemId)!;
      if (!stays.has(entry.itemId)) {
        steps.push(moveItem(playlistId, item.id, item.videoId, previous));
        summary.push(
          `Move ${named(item.title, item.videoId)} from ${index + 1} to ${position + 1}`,
        );
      }
      previous = entry.itemId;
      return;
    }
    const append = position > lastKept;
    steps.push(
      insertItem(playlistId, entry.videoId, append ? undefined : previous),
    );
    added.set(entry, steps.length - 1);
    previous = stepRef(steps.length - 1);
    const old = entry.replaces ? byId.get(entry.replaces)!.item : null;
    const note = entry.note ? ` (${entry.note})` : "";
    summary.push(
      old
        ? `Replace ${named(old.title, old.videoId)} with ${named(entry.title, entry.videoId)} at ${position + 1}${note}`
        : `Add ${named(entry.title, entry.videoId)} at ${position + 1}`,
    );
  });
  const replacements = new Map(
    [...added].flatMap(([entry, step]) =>
      "replaces" in entry && entry.replaces
        ? [[entry.replaces, step] as const]
        : [],
    ),
  );
  const staying = new Set(kept);
  current.forEach((item, index) => {
    if (staying.has(item.id)) return;
    const step = remove("playlistItems", item.id);
    const needed = replacements.get(item.id);
    // Keep the old video if its replacement could not be added.
    steps.push(needed === undefined ? step : { ...step, requires: needed });
    if (needed === undefined)
      summary.push(
        `Remove ${named(item.title, item.videoId)} from ${index + 1}`,
      );
  });
  return { steps, summary, added };
}

export type SortField =
  "title" | "channel" | "added" | "published" | "duration" | "views" | "likes";
export type SortRule = {
  field: SortField;
  direction?: "ascending" | "descending";
};

const sortValue: Record<SortField, (item: Item) => string | number> = {
  title: (x) => x.title,
  channel: (x) => x.channel,
  added: (x) => x.addedAt,
  published: (x) => x.publishedAt,
  duration: (x) => x.duration ?? 0,
  views: (x) => x.views ?? 0,
  likes: (x) => x.likes ?? 0,
};

// Later rules break ties. Unavailable videos go last, in their current order.
export function sortItems(items: Item[], rules: SortRule[]) {
  const available = items.filter((x) => !x.unavailable);
  available.sort((a, b) => {
    for (const { field, direction } of rules) {
      const x = sortValue[field](a),
        y = sortValue[field](b);
      const difference =
        typeof x === "number"
          ? x - (y as number)
          : x.localeCompare(y as string);
      if (difference)
        return direction === "descending" ? -difference : difference;
    }
    return 0;
  });
  return [...available, ...items.filter((x) => x.unavailable)];
}

// Groups of two or more; the first of each group is the one to keep. A song
// match also needs lengths within three seconds of each other.
export function duplicates(items: Item[], match: "video" | "song") {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    if (!item.videoId || (match === "song" && item.unavailable)) continue;
    const key =
      match === "video"
        ? item.videoId
        : songKey(
            describeSong(
              item.video || {
                snippet: { title: item.title, channelTitle: item.channel },
              },
            ),
          );
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  return [...groups.values()].flatMap((group) => {
    if (match === "video") return group.length > 1 ? [group] : [];
    const clusters: Item[][] = [];
    for (const item of group) {
      const near = clusters.find(
        (c) =>
          c[0].videoId === item.videoId ||
          Math.abs((c[0].duration ?? 0) - (item.duration ?? 0)) <= 3,
      );
      if (near) near.push(item);
      else clusters.push([item]);
    }
    return clusters.filter((c) => c.length > 1);
  });
}

// Compares by video ID. Order is compared over the videos all of them share.
export function compare(playlists: { playlistId: string; items: Item[] }[]) {
  const sets = playlists.map((p) => new Set(p.items.map((x) => x.videoId)));
  const shared = [...sets[0]].filter((id) => sets.every((s) => s.has(id)));
  const inAll = new Set(shared);
  const orders = playlists.map((p) =>
    [...new Set(p.items.map((x) => x.videoId))]
      .filter((id) => inAll.has(id))
      .join(),
  );
  return {
    inAll: shared,
    onlyIn: playlists.map((p, i) => ({
      playlistId: p.playlistId,
      videoIds: [...sets[i]].filter((id) =>
        sets.every((s, j) => i === j || !s.has(id)),
      ),
    })),
    sameOrder: orders.every((order) => order === orders[0]),
    // For each later playlist, the fewest shared videos that would have to
    // move for it to follow the first one's order.
    outOfOrder: playlists.slice(1).map((p, i) => {
      const rank = new Map(
        [...sets[0]].filter((id) => inAll.has(id)).map((id, at) => [id, at]),
      );
      const ids = [...sets[i + 1]].filter((id) => inAll.has(id));
      const run = heaviestIncreasing(
        ids.map((id) => rank.get(id)!),
        ids.map(() => 1),
      );
      return {
        playlistId: p.playlistId,
        videoIds: ids.filter((_, at) => !run.has(at)),
      };
    }),
  };
}

// The target's items in the order their videos have in `sources`. Items that
// only the target has, and unavailable ones, stay where they are.
export function followOrder(current: Item[], sources: Item[]) {
  const rank = new Map<string, number>();
  for (const item of sources)
    if (!rank.has(item.videoId)) rank.set(item.videoId, rank.size);
  const shared = current
    .filter((x) => !x.unavailable && rank.has(x.videoId))
    .sort((a, b) => rank.get(a.videoId)! - rank.get(b.videoId)!);
  return reorder(
    current,
    shared.map((x) => x.id),
  );
}
