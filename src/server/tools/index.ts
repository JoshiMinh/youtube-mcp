// Every tool this server offers, and the one way to run one.
import { type Identity, requireScope } from "../auth";
import { AppError } from "../errors";
import { readTools } from "./read";
import { writeTools } from "./write";
import { workflowTools } from "./workflow";
import { playlistTools } from "./playlists";
import { musicTools } from "./music";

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
  return tool.run(identity, tool.input.parse(args));
}
