import { oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/server/auth";
import { configured } from "@/server/config";
export const GET = (request: Request) =>
  configured()
    ? oauthProviderOpenIdConfigMetadata(auth(), {
        headers: { "Access-Control-Allow-Origin": "*" },
      })(request)
    : Response.json({ error: "setup_required" }, { status: 503 });
