import { appUrl } from "@/server/config";
export function GET() {
  return new Response(
    `# YouTube MCP setup\n\n1. Open ${appUrl()}/credentials and connect an invited account to YouTube.\n2. Add ${appUrl()}/mcp to a compatible client's custom connector settings. Select Streamable HTTP and OAuth.\n3. Complete browser sign-in and connector consent. Do not paste tokens into chat.\n4. Call youtube_get_connection_status, select an owned connectionId, then call youtube_list_playlists.\n5. Show approval_required reviewUrl to the user. Only dashboard approval permits youtube_start_operation.\n6. Poll youtube_get_job after a bounded chunk. Resume only when the user requests it; report partial or uncertain results honestly.\n\nSupported app scopes: youtube:read, youtube:write, analytics:read, jobs:manage. Google permissions are separate.\n\nUnsupported: Watch History, Watch Later, YouTube Music library access, media downloads, arbitrary-channel private analytics.\n\nClient setup varies by platform and workspace policy; see ${appUrl()}/connect.\n`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
}
