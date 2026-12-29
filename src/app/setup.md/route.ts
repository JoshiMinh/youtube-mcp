import { appUrl } from "@/server/config";
export function GET() {
  const origin = appUrl(),
    url = `${origin}/mcp`;
  return new Response(
    `# YouTube MCP setup

You are an agent adding this connector for your user. The server is remote, speaks Streamable HTTP and uses OAuth. There is nothing to install and no API key.

## 1. Add the server

Use the section for the client you are running in.

- Claude Code: run \`claude mcp add --transport http youtube ${url}\`, then ask the user to run \`/mcp\` and sign in.
- Codex CLI: run \`codex mcp add youtube --url ${url}\`, then \`codex mcp login youtube\`.
- Cursor: add to \`~/.cursor/mcp.json\`: \`{"mcpServers":{"youtube":{"url":"${url}"}}}\`
- VS Code: add to \`.vscode/mcp.json\`: \`{"servers":{"youtube":{"type":"http","url":"${url}"}}}\`
- Claude web or desktop: the user opens Settings, then Connectors, adds a custom connector and pastes \`${url}\`.
- ChatGPT: the user adds \`${url}\` as a custom MCP server with OAuth.
- Other clients: add \`${url}\` as a Streamable HTTP server with OAuth.

Merge with any existing config file instead of replacing it.

## 2. Sign in

The user completes sign-in and connector consent in their browser. Do not paste tokens into chat. Hosted access is invite only. To connect a YouTube channel, the user opens ${origin}/account#credentials.

## 3. Check it works

Call youtube_get_connection_status, select an owned connectionId, then call youtube_list_playlists.

## Rules

- Show the reviewUrl of an approval_required result to the user. Only dashboard approval permits youtube_start_operation.
- Poll youtube_get_job after a bounded chunk. Resume only when the user asks. Report partial or uncertain results honestly.

Supported app scopes: youtube:read, youtube:write, analytics:read, jobs:manage. Google permissions are separate.

Unsupported: Watch History, Watch Later, YouTube Music library access, media downloads, private analytics for other people's channels.

Client setup varies by platform and workspace policy. See ${origin}/account#connect.
`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
}
