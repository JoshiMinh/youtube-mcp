import { appUrl, scopes } from "@/server/config";

export function GET() {
  return Response.json(
    {
      resource: `${appUrl()}/mcp`,
      authorization_servers: [`${appUrl()}/api/auth`],
      scopes_supported: scopes,
      bearer_methods_supported: ["header"],
      resource_name: "YouTube MCP",
      resource_documentation: `${appUrl()}/docs`,
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
