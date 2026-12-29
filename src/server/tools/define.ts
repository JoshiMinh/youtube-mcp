// How a tool is declared: plain reads, changes that may need approval, and
// everything else.
import { z } from "zod";
import type { Identity } from "../auth";
import { youtube } from "../youtube";
import { propose, directWrite, ownedPlaylist, snapshot } from "../operations";
import type { Step, Snapshot } from "../operations";

export type Scope =
  "youtube:read" | "youtube:write" | "analytics:read" | "jobs:manage";
export type Tool = {
  name: string;
  title: string;
  description: string;
  scope: Scope;
  write: boolean;
  destructive: boolean;
  // Superseded by another tool: still answers calls, but is not listed.
  hidden?: boolean;
  input: z.ZodObject;
  run: (identity: Identity, args: any) => Promise<unknown>;
};
type Args<S extends z.ZodRawShape> = z.output<z.ZodObject<S>>;
type About = {
  title: string;
  description: string;
  destructive?: boolean;
  hidden?: boolean;
};

export const id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/);
export const connectionId = z
  .uuid()
  .describe("An active owned connection from youtube_get_connection_status.");
export const connected = { connectionId };
export const page = {
  pageToken: z.string().max(1024).optional(),
  maxResults: z.number().int().min(1).max(50).default(25),
};
export const paging = (args: { pageToken?: string; maxResults: number }) => ({
  pageToken: args.pageToken,
  maxResults: args.maxResults,
});

export function tool<S extends z.ZodRawShape>(
  name: string,
  {
    input,
    run,
    scope = "youtube:read",
    destructive = false,
    ...about
  }: About & {
    scope?: Scope;
    input: S;
    run: (identity: Identity, args: Args<S>) => Promise<unknown>;
  },
): Tool {
  return {
    ...about,
    name: `youtube_${name}`,
    scope,
    write: scope === "youtube:write" || scope === "jobs:manage",
    destructive,
    input: z.object(input),
    run,
  };
}

// YouTube pads every answer: an etag per object, a `localized` copy of the
// title and description, and five sizes of each thumbnail. None of it helps an
// assistant, and it all has to be read.
export function compact(value: unknown): any {
  if (Array.isArray(value)) return value.map(compact);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) => {
      if (key === "etag" || key === "localized") return [];
      if (key === "thumbnails" && entry) {
        const size = "medium" in entry ? "medium" : Object.keys(entry)[0];
        return size ? [[key, { [size]: (entry as any)[size] }]] : [];
      }
      return [[key, compact(entry)]];
    }),
  );
}

// One GET against the Data API.
export function read<S extends z.ZodRawShape>(
  name: string,
  {
    path,
    params,
    ...def
  }: About & {
    input: S;
    path: string;
    params: (args: Args<S>) => Record<string, unknown>;
  },
): Tool {
  return tool(name, {
    ...def,
    run: async ({ userId }, args) =>
      compact(
        await youtube(
          userId,
          (args as { connectionId?: string }).connectionId,
          path,
          params(args),
        ),
      ),
  });
}

type Plan = {
  steps: Step[];
  // Whether the change itself needs dashboard approval. Touching a playlist
  // that is not private always does.
  approval: boolean;
  playlistId?: string;
  check?: (current: Snapshot) => void;
};
export const request = {
  connectionId,
  requestId: z
    .uuid()
    .describe(
      "A unique idempotency key. Reuse it only when retrying identical parameters.",
    ),
};

// A write that runs at once, or becomes a proposal the owner approves.
export function change<S extends z.ZodRawShape>(
  name: string,
  {
    input,
    plan,
    ...about
  }: About & { input: S; plan: (args: Args<S>) => Plan },
): Tool {
  return tool(name, {
    ...about,
    scope: "youtube:write",
    input: { ...request, ...input },
    run: async ({ userId }, args) => {
      const { connectionId, requestId } = args as {
        connectionId: string;
        requestId: string;
      };
      let { steps, approval, playlistId, check } = plan(args as Args<S>);
      const snapshots: Snapshot[] = [];
      if (playlistId) {
        const playlist = await ownedPlaylist(userId, connectionId, playlistId);
        approval ||= playlist.status.privacyStatus !== "private";
        if (approval) {
          const current = await snapshot(userId, connectionId, playlistId);
          check?.(current);
          snapshots.push(current);
        }
      }
      return approval
        ? propose(userId, connectionId, name, args, steps, snapshots)
        : directWrite(userId, connectionId, requestId, steps[0]);
    },
  });
}
