import { betterAuth, APIError } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { oauthProvider } from "@better-auth/oauth-provider";
import { oauthProviderResourceClient } from "@better-auth/oauth-provider/resource-client";
import { cimd } from "@better-auth/cimd";
import { store, list } from "./store";
import { firestoreAdapter } from "better-auth-firestore";
import { appUrl, requireEnv, scopes } from "./config";
import { safeMetadataFetch } from "./metadata-fetch";
import { AppError } from "./errors";

export async function invited(email: string) {
  if (
    (process.env.PILOT_EMAILS || "")
      .split(",")
      .some((x) => x.trim().toLowerCase() === email.toLowerCase())
  )
    return true;
  const matches = await list(
    "app_invitations",
    [["email", "==", email.toLowerCase()]],
    10,
  );
  return matches.some(
    (row) => !row.revoked_at && new Date(row.expires_at).getTime() > Date.now(),
  );
}
function createAuth() {
  return betterAuth({
    appName: "YouTube MCP",
    baseURL: appUrl(),
    secret: requireEnv("BETTER_AUTH_SECRET"),
    database: firestoreAdapter({ firestore: store(), debugLogs: false }),
    disabledPaths: ["/token"],
    socialProviders: {
      google: {
        clientId: requireEnv("GOOGLE_CLIENT_ID"),
        clientSecret: requireEnv("GOOGLE_CLIENT_SECRET"),
        prompt: "select_account",
      },
    },
    account: { encryptOAuthTokens: true, accountLinking: { enabled: false } },
    session: { expiresIn: 60 * 60 * 24 * 7, cookieCache: { enabled: false } },
    rateLimit: { enabled: true, storage: "database", window: 60, max: 60 },
    trustedOrigins: [appUrl()],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (!user.emailVerified || !(await invited(user.email)))
              throw new APIError("FORBIDDEN", {
                message:
                  "This pilot is invitation only. Contact the operator for access.",
              });
            return { data: user };
          },
        },
      },
    },
    plugins: [
      jwt({
        disableSettingJwtHeader: true,
        jwt: { issuer: `${appUrl()}/api/auth` },
      }),
      oauthProvider({
        loginPage: "/sign-in",
        consentPage: "/consent",
        scopes: ["openid", "profile", "email", "offline_access", ...scopes],
        resources: [
          {
            identifier: `${appUrl()}/mcp`,
            allowedScopes: [...scopes],
            accessTokenTtl: 900,
          },
        ],
        clientRegistrationDefaultResources: [`${appUrl()}/mcp`],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultScopes: [
          "openid",
          "offline_access",
          ...scopes,
        ],
        grantTypes: ["authorization_code", "refresh_token"],
        rateLimit: {
          register: { window: 60, max: 5 },
          token: { window: 60, max: 30 },
        },
      }),
      cimd({ fetchClientMetadataResource: safeMetadataFetch }),
      nextCookies(),
    ],
  });
}
let instance: ReturnType<typeof createAuth>;
export function auth() {
  return (instance ??= createAuth());
}
export type Identity = { userId: string; scopes: string[]; clientId?: string };
export async function sessionIdentity(headers: Headers): Promise<Identity> {
  const s = await auth().api.getSession({ headers });
  if (!s || !s.user.emailVerified || !(await invited(s.user.email)))
    throw new AppError(
      "unauthorized",
      "Sign in with an invited Google account.",
      401,
    );
  return { userId: s.user.id, scopes: [...scopes] };
}
export async function mcpIdentity(request: Request): Promise<Identity> {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token)
    throw new AppError(
      "unauthorized",
      "Connect with OAuth to access YouTube.",
      401,
    );
  const verifier = oauthProviderResourceClient(auth()).getActions();
  const payload = await verifier.verifyAccessTokenRequest(request, {
    verifyOptions: {
      audience: `${appUrl()}/mcp`,
      issuer: `${appUrl()}/api/auth`,
    },
  });
  const clientId = payload.client_id || payload.azp;
  if (!payload.sub || typeof clientId !== "string")
    throw new AppError(
      "invalid_token",
      "A user authorization grant is required.",
      401,
    );
  // Local JWT verification alone cannot observe revoked grants. Require the
  // live consent and (when present) the provider session on every request.
  const adapter = (await auth().$context).adapter;
  const consents = await adapter.findMany<any>({
    model: "oauthConsent",
    where: [
      { field: "userId", value: payload.sub },
      { field: "clientId", value: clientId },
    ],
  });
  const currentConsents = consents.filter(
    (r) =>
      typeof payload.iat === "number" &&
      new Date(r.createdAt).getTime() <= payload.iat * 1000,
  );
  if (!currentConsents.length)
    throw new AppError(
      "invalid_token",
      "This connector authorization was revoked.",
      401,
    );
  if (typeof payload.sid === "string") {
    const active = await adapter.findOne<any>({
      model: "session",
      where: [
        { field: "id", value: payload.sid },
        { field: "userId", value: payload.sub },
      ],
    });
    if (!active || new Date(active.expiresAt).getTime() <= Date.now())
      throw new AppError(
        "invalid_token",
        "The connector session expired.",
        401,
      );
  }
  const user = await adapter.findOne<any>({
    model: "user",
    where: [{ field: "id", value: payload.sub }],
  });
  if (!user?.emailVerified || !(await invited(user.email)))
    throw new AppError(
      "forbidden",
      "Pilot access is no longer available.",
      403,
    );
  const granted = new Set(currentConsents.flatMap((r) => r.scopes as string[]));
  return {
    userId: payload.sub,
    clientId,
    scopes: (typeof payload.scope === "string"
      ? payload.scope.split(" ")
      : []
    ).filter((s) => granted.has(s)),
  };
}
export function requireScope(identity: Identity, scope: string) {
  if (!identity.scopes.includes(scope))
    throw new AppError(
      "insufficient_scope",
      `Reconnect with ${scope} permission.`,
      403,
    );
}
