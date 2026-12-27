// Tools for approved operations and the jobs that carry them out.
import { z } from "zod";
import { operation } from "../operations";
import { start, job, resume, cancel } from "../jobs";
import { tool } from "./define";

const operationId = z.uuid();
const jobId = z.uuid();

export const workflowTools = [
  tool("get_operation", {
    title: "Operation preview",
    description:
      "Use this to inspect a pending operation and its exact changes. Approval only happens in the account dashboard.",
    input: { operationId },
    run: async ({ userId }, a) => {
      const op = await operation(userId, a.operationId);
      return {
        id: op.id,
        kind: op.kind,
        status: op.status,
        parameters: op.parameters,
        steps: op.steps,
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
    description: "Use this to inspect saved progress and partial results.",
    input: { jobId },
    run: ({ userId }, a) => job(userId, a.jobId),
  }),
  tool("resume_job", {
    title: "Resume a paused job",
    description:
      "Use this when the user requests resume. Rechecks permissions, source state, approval expiry, and quota. Uncertain writes require review.",
    scope: "jobs:manage",
    destructive: true,
    input: { jobId },
    run: ({ userId }, a) => resume(userId, a.jobId),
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
