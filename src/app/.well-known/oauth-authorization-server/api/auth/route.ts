import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { oauthMetadata } from "@/server/http";

export const GET = oauthMetadata(oauthProviderAuthServerMetadata);
