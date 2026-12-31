// Every tool this server offers, and the one way to run one.
import { type Identity, requireScope } from "../auth";
import { AppError } from "../errors";
import { readTools } from "./read";
import { writeTools } from "./write";
import { workflowTools } from "./workflow";
import { playlistTools } from "./playlists";
import { musicTools } from "./music";
import { start } from "../jobs";
import { unfinishedOperation } from "../operations";

export const tools = [
  ...readTools,
  ...writeTools,
  ...workflowTools,
  ...playlistTools,
  ...musicTools,
];
const byName = new Map(tools.map((tool) => [tool.name, tool]));

export async function executeTool(
  name: string,
  args: unknown,
  identity: Identity,
) {
  const tool = byName.get(name);
  if (!tool)
    throw new AppError("unknown_tool", "Choose a tool from the directory.");
  requireScope(identity, tool.scope);
  const input = tool.input.parse(args);
  if (tool.scope === "youtube:write") {
    const existing = await unfinishedOperation(
      identity.userId,
      name.slice("youtube_".length),
      input,
    );
    if (existing) return start(identity.userId, existing.id);
  }
  const result = await tool.run(identity, input);
  if (
    result &&
    typeof result === "object" &&
    "status" in result &&
    result.status === "ready" &&
    "operationId" in result &&
    typeof result.operationId === "string"
  ) {
    return { ...result, ...(await start(identity.userId, result.operationId)) };
  }
  return result;
}
