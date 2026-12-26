import { OAuth2Client } from "google-auth-library";
import { owned } from "./db";
import { appUrl, requireEnv } from "./config";
import { seal, unseal } from "./security";
import { reserve } from "./quota";
import { AppError } from "./errors";
export type Connection = {
  id: string;
  user_id: string;
  channel_id: string;
  title: string;
  access_token: string;
  refresh_token: string | null;
  expires_at: Date;
  scopes: string[];
  permissions: string[];
  status: string;
};
export function googleClient() {
  return new OAuth2Client(
    requireEnv("GOOGLE_CLIENT_ID"),
    requireEnv("GOOGLE_CLIENT_SECRET"),
    `${appUrl()}/api/google/callback`,
  );
}
export async function connection(
  userId: string,
  id: string,
): Promise<Connection> {
  const row = await owned(
    userId,
    async (c) =>
      (
        await c.query(
          "SELECT * FROM google_connections WHERE id=$1 AND user_id=$2",
          [id, userId],
        )
      ).rows[0],
  );
  if (!row || row.status !== "active")
    throw new AppError(
      "connection_required",
      "Connect an active YouTube account in the dashboard.",
      403,
    );
  return row;
}
export async function accessToken(userId: string, id: string) {
  return owned(userId, async (c) => {
    const row = (
      await c.query(
        "SELECT * FROM google_connections WHERE id=$1 AND user_id=$2 FOR UPDATE",
        [id, userId],
      )
    ).rows[0] as Connection | undefined;
    if (!row || row.status !== "active")
      throw new AppError(
        "connection_required",
        "Reconnect your YouTube account.",
        403,
      );
    if (new Date(row.expires_at).getTime() > Date.now() + 60000)
      return unseal(row.access_token);
    if (!row.refresh_token)
      throw new AppError(
        "reconnect_required",
        "Your Google session expired. Reconnect in the dashboard.",
        403,
      );
    const client = googleClient();
    client.setCredentials({ refresh_token: unseal(row.refresh_token) });
    try {
      const { credentials } = await client.refreshAccessToken();
      if (!credentials.access_token) throw new Error("No Google access token");
      await c.query(
        "UPDATE google_connections SET access_token=$1,refresh_token=COALESCE($2,refresh_token),expires_at=$3,last_validated_at=now() WHERE id=$4 AND user_id=$5",
        [
          seal(credentials.access_token),
          credentials.refresh_token ? seal(credentials.refresh_token) : null,
          new Date(credentials.expiry_date || Date.now() + 3500000),
          id,
          userId,
        ],
      );
      return credentials.access_token;
    } catch (error) {
      const reason = (error as { response?: { data?: { error?: string } } })
        .response?.data?.error;
      if (reason === "invalid_grant")
        throw new AppError(
          "google_revoked",
          "Google authorization expired or was revoked. Reconnect your account.",
          403,
        );
      throw new AppError(
        "upstream_unavailable",
        "Google token refresh is temporarily unavailable. Retry later.",
        503,
      );
    }
  });
}
export type GoogleResult = {
  items?: Record<string, any>[];
  nextPageToken?: string;
  [key: string]: any;
};
export async function youtube(
  userId: string,
  connectionId: string | undefined,
  path: string,
  params: Record<string, unknown> = {},
  method = "GET",
  body?: unknown,
  analytics = false,
): Promise<GoogleResult> {
  let token: string | undefined;
  if (connectionId) {
    const conn = await connection(userId, connectionId);
    const capability = analytics
      ? "analytics"
      : method === "GET"
        ? "read"
        : "write";
    if (!conn.permissions.includes(capability))
      throw new AppError(
        "permission_disabled",
        `Enable ${capability} access for this connection.`,
        403,
      );
    const scope = analytics
      ? "yt-analytics.readonly"
      : method === "GET"
        ? "youtube.readonly"
        : "youtube.force-ssl";
    if (
      !conn.scopes.some((x) => x.endsWith(scope)) &&
      !(
        method === "GET" &&
        !analytics &&
        conn.scopes.some((x) => x.endsWith("youtube.force-ssl"))
      )
    )
      throw new AppError(
        "google_scope_required",
        `Reconnect Google with ${capability} permission.`,
        403,
      );
    token = await accessToken(userId, connectionId);
  } else if (method !== "GET" || analytics || !process.env.GOOGLE_API_KEY)
    throw new AppError(
      "connection_required",
      "Select an owned Google connection.",
      403,
    );
  await reserve(
    userId,
    path === "search" ? "search" : "general",
    path === "search" || method === "GET" ? 1 : 50,
    `${path}.${method}`,
  );
  const url = new URL(
    analytics
      ? `https://youtubeanalytics.googleapis.com/v2/${path}`
      : `https://www.googleapis.com/youtube/v3/${path}`,
  );
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  if (!token) url.searchParams.set("key", requireEnv("GOOGLE_API_KEY"));
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
  } catch {
    throw new AppError(
      method === "GET" ? "upstream_unavailable" : "write_uncertain",
      method === "GET"
        ? "YouTube could not be reached. Retry later."
        : "The response was lost. Reconcile the result before retrying this write.",
      503,
    );
  }
  if (response.status === 204) return {};
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = data.error?.errors?.[0]?.reason;
    if (reason === "quotaExceeded" || response.status === 429)
      throw new AppError(
        "quota_exhausted",
        "Google's API allowance is exhausted. Resume after its quota resets.",
        429,
      );
    if (response.status >= 500 && method !== "GET")
      throw new AppError(
        "write_uncertain",
        "Google may have applied this change. Reconcile before retrying.",
        503,
      );
    throw new AppError(
      "youtube_error",
      `YouTube rejected the request (${reason || response.status}). Check ownership, availability, and Google permissions.`,
      response.status === 403 ? 403 : 400,
    );
  }
  return data;
}
export async function playlistItems(
  userId: string,
  id: string,
  playlistId: string,
) {
  const items: Record<string, any>[] = [];
  let pageToken: string | undefined;
  do {
    const r = await youtube(userId, id, "playlistItems", {
      part: "snippet,contentDetails",
      playlistId,
      maxResults: 50,
      pageToken,
    });
    items.push(...(r.items || []));
    pageToken = r.nextPageToken;
    if (items.length > 2000)
      throw new AppError(
        "playlist_too_large",
        "This pilot previews at most 2,000 items per playlist. Use a smaller playlist.",
      );
  } while (pageToken);
  return items;
}
