// Tools for approved operations and the jobs that carry them out.
import { z } from "zod";
import { operation } from "../operations";
import { start, job, resume, cancel, verify } from "../jobs";
import { tool } from "./define";

const operationId = z.uuid();
const jobId = z.uuid();

// Long ID lists in the parameters would crowd out the changes themselves.
const shorten = (value: unknown): unknown => {
  if (Array.isArray(value))
    return value.length > 50
      ? [...value.slice(0, 50).map(shorten), `${value.length - 50} more`]
      : value.map(shorten);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, shorten(entry)]),
  );
};

export const workflowTools = [
  tool("get_operation", {
    title: "Operation preview",
    description:
      "Use this to inspect a pending operation and its exact changes. Long operations are paged with offset. Approval only happens in the account dashboard.",
    input: {
      operationId,
      offset: z.number().int().min(0).default(0),
      limit: z.number().int().min(1).max(200).default(100),
    },
    run: async ({ userId }, a) => {
      const op = await operation(userId, a.operationId);
      const end = a.offset + a.limit;
      const total = op.steps?.length || 0;
      return {
        id: op.id,
        kind: op.kind,
        status: op.status,
        parameters: shorten(op.parameters),
        ...(op.summary && { summary: op.summary.slice(a.offset, end) }),
        steps: op.steps?.slice(a.offset, end),
        ...(total > a.limit && {
          totalSteps: total,
          ...(end < total && { nextOffset: end }),
        }),
        expiresAt: op.expires_at,
      };
    },
  }),
  tool("start_operation", {
    title: "Start approved changes",
    description:
      "Use this after the user approves the operation in the dashboard. Repeated calls reuse the existing job.",
    scope: "jobs:manage",
    destructive: true,
    input: { operationId },
    run: ({ userId }, a) => start(userId, a.operationId),
  }),
  tool("get_job", {
    title: "Playlist job status",
    description:
      "Use this to inspect saved progress and partial results. A finished job records whether YouTube shows the changes; verify=true checks again.",
    input: { jobId, verify: z.boolean().optional() },
    run: ({ userId }, a) =>
      a.verify ? verify(userId, a.jobId) : job(userId, a.jobId),
  }),
  tool("resume_job", {
    title: "Resume a paused job",
    description:
      "Use this when the user requests resume. Rechecks permissions, source state, job expiry, and quota. After a lost response it first reads YouTube to see whether the write happened. skipFailed passes over steps YouTube rejects, such as removed videos.",
    scope: "jobs:manage",
    destructive: true,
    input: { jobId, skipFailed: z.boolean().optional() },
    run: ({ userId }, a) =>
      a.skipFailed
        ? resume(userId, a.jobId, { skipFailed: true })
        : resume(userId, a.jobId),
  }),
  tool("cancel_job", {
    title: "Stop future job steps",
    description:
      "Use this when the user asks to cancel. Completed changes remain and a write already in flight may finish.",
    scope: "jobs:manage",
    input: { jobId },
    run: ({ userId }, a) => cancel(userId, a.jobId),
  }),
];
