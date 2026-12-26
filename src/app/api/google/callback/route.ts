import { sessionIdentity } from "@/server/auth";
import { db, owned } from "@/server/db";
import { googleClient } from "@/server/youtube";
import { appUrl } from "@/server/config";
import { digest, seal, unseal } from "@/server/security";
import { reserve } from "@/server/quota";
export async function GET(request: Request) {
  try {
    const identity = await sessionIdentity(request.headers),
      url = new URL(request.url);
    if (url.searchParams.has("error"))
      return Response.redirect(`${appUrl()}/dashboard?notice=google_denied`);
    const state = url.searchParams.get("state"),
      code = url.searchParams.get("code");
    if (!state || !code) throw new Error("Missing OAuth response");
    const { rows } = await db().query(
      "DELETE FROM google_states WHERE state_hash=$1 AND user_id=$2 AND expires_at>now() RETURNING verifier",
      [digest(state), identity.userId],
    );
    if (!rows[0]) throw new Error("Invalid OAuth state");
    const { tokens } = await googleClient().getToken({
      code,
      codeVerifier: unseal(rows[0].verifier),
    });
    if (!tokens.access_token) throw new Error("Missing token");
    await reserve(identity.userId, "general", 1, "channels.GET");
    const response = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
        signal: AbortSignal.timeout(10000),
      },
    );
    const data = await response.json();
    const channel = data.items?.[0];
    if (!response.ok || !channel) throw new Error("No YouTube channel");
    const scopes = (tokens.scope || "").split(" ");
    const permissions = [
      "read",
      ...(scopes.some((s) => s.endsWith("youtube.force-ssl")) ? ["write"] : []),
      ...(scopes.some((s) => s.endsWith("yt-analytics.readonly"))
        ? ["analytics"]
        : []),
    ];
    await owned(identity.userId, (c) =>
      c.query(
        "INSERT INTO google_connections(user_id,channel_id,title,access_token,refresh_token,expires_at,scopes,permissions) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id,channel_id) DO UPDATE SET title=EXCLUDED.title,access_token=EXCLUDED.access_token,refresh_token=COALESCE(EXCLUDED.refresh_token,google_connections.refresh_token),expires_at=EXCLUDED.expires_at,scopes=EXCLUDED.scopes,permissions=EXCLUDED.permissions,status='active',last_validated_at=now()",
        [
          identity.userId,
          channel.id,
          channel.snippet.title,
          seal(tokens.access_token!),
          tokens.refresh_token ? seal(tokens.refresh_token) : null,
          new Date(tokens.expiry_date || Date.now() + 3500000),
          scopes,
          permissions,
        ],
      ),
    );
    return Response.redirect(`${appUrl()}/dashboard?notice=connected`);
  } catch {
    return Response.redirect(`${appUrl()}/dashboard?notice=connection_failed`);
  }
}
