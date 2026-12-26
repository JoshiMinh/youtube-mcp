import { appUrl } from "@/server/config";
export function GET() {
  return new Response(
    `# YouTube MCP\n\nSecure multi-user YouTube access through official APIs.\n\n- Setup: ${appUrl()}/setup.md\n- Documentation: ${appUrl()}/docs\n- Tools: ${appUrl()}/tools\n- MCP endpoint: ${appUrl()}/mcp\n- Privacy: ${appUrl()}/privacy\n\nUse Streamable HTTP and per-user OAuth. A URL does not grant account access. Never request Google credentials in chat.\n`,
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
}
