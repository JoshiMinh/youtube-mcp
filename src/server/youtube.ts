import { OAuth2Client } from "google-auth-library";
import { getOwned, update, atomic, ref } from "./store";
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
  const row = await getOwned("app_connections", id, userId);
  if (row.status !== "active")
    throw new AppError(
      "connection_required",
      "Connect an active YouTube account in the dashboard.",
      403,
    );
  return row as Connection;
}
// Takes the row the caller has already checked, so one call reads it once.
export async function accessToken(userId: string, row: Connection) {
  const { id } = row;
  if (new Date(row.expires_at).getTime() > Date.now() + 60000)
    return unseal(row.access_token);
  if (!row.refresh_token)
    throw new AppError(
      "reconnect_required",
      "Your Google session expired. Reconnect in the dashboard.",
      403,
    );
  const client = googleClient();
  const refreshToken = unseal(row.refresh_token);
  client.setCredentials({ refresh_token: refreshToken });
  try {
    const { credentials } = await client.refreshAccessToken();
    if (!credentials.access_token) throw new Error("Missing token");
    await atomic(async (tx) => {
      const current = await getOwned("app_connections", id, userId, tx);
      if (
        current.status !== "active" ||
        current.refresh_token !== row.refresh_token
      )
        throw new AppError(
          "reconnect_required",
          "The Google connection changed. Retry from the dashboard.",
          403,
        );
      // The library hands the same refresh token back. Re-sealing it would
      // change the stored value and fail every renewal running alongside.
      const rotated =
        credentials.refresh_token && credentials.refresh_token !== refreshToken;
      tx.update(ref("app_connections", id), {
        access_token: seal(credentials.access_token!),
        refresh_token: rotated
          ? seal(credentials.refresh_token!)
          : row.refresh_token,
        expires_at: new Date(credentials.expiry_date || Date.now() + 3500000),
        last_validated_at: new Date(),
      });
    });
    return credentials.access_token;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (
      (error as { response?: { data?: { error?: string } } }).response?.data
        ?.error === "invalid_grant"
    )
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
}
export type GoogleResult = {
  items?: Record<string, any>[];
  nextPageToken?: string;
  [key: string]: any;
};
// Rejections a user or a job can act on, by Google's reason code.
const knownReasons: Record<string, [string, string]> = {
  rateLimitExceeded: [
    "rate_limited",
    "YouTube is limiting requests. Wait a minute, then retry.",
  ],
  userRateLimitExceeded: [
    "rate_limited",
    "YouTube is limiting requests. Wait a minute, then retry.",
  ],
  manualSortRequired: [
    "manual_sort_required",
    "Set this playlist to manual sorting in YouTube, then retry.",
  ],
  videoNotFound: ["video_not_found", "That video is unavailable."],
  videoAlreadyInPlaylist: [
    "duplicate_video",
    "YouTube refused to add that video to the playlist a second time.",
  ],
  playlistContainsMaximumNumberOfVideos: [
    "playlist_full",
    "The playlist has reached YouTube’s size limit.",
  ],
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
    token = await accessToken(userId, conn);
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
    const known = knownReasons[reason];
    if (known) throw new AppError(known[0], known[1]);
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
