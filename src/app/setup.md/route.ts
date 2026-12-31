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

The user completes sign-in and connector consent in their browser. Do not paste tokens into chat. Only the owner can authorize an assistant. To connect a YouTube channel, the user opens ${origin}/account#credentials.

## 3. Check it works

Call youtube_get_connection_status, select an owned connectionId, then call youtube_list_playlists.

## Rules

- Carry out only the YouTube changes the owner requested. Writes start immediately.
- Use youtube_resume_job with the returned job ID to continue unfinished work. Check YouTube before retrying a write whose result was lost.

Supported app scopes: youtube:read, youtube:write, analytics:read, jobs:manage. Google permissions are separate.

Unsupported: Watch History, Watch Later, YouTube Music library access, media downloads, private analytics for other people's channels.

Client setup varies by platform and workspace policy. See ${origin}/account#connect.
`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
}
