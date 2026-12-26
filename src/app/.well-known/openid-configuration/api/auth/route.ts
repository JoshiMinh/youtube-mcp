import { oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { oauthMetadata } from "@/server/http";

export const GET = oauthMetadata(oauthProviderOpenIdConfigMetadata);
