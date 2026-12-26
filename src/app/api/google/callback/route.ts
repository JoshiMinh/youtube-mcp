import { sessionIdentity } from "@/server/auth";
import { atomic, getOwned, ref, get } from "@/server/store";
import { randomUUID } from "node:crypto";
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
    const stateRecord = await atomic(async (tx) => {
      const record = await getOwned(
        "app_google_states",
        digest(state),
        identity.userId,
        tx,
      );
      if (new Date(record.expires_at).getTime() <= Date.now())
        throw new Error("Expired OAuth state");
      tx.delete(ref("app_google_states", record.id));
      return record;
    });
    const { tokens } = await googleClient().getToken({
      code,
      codeVerifier: unseal(stateRecord.verifier),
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
    const key = digest({ userId: identity.userId, channelId: channel.id });
    await atomic(async (tx) => {
      const mapping = await get("app_connection_keys", key, tx),
        id = mapping?.connection_id || randomUUID();
      const previous = await get("app_connections", id, tx);
      if (previous && previous.user_id !== identity.userId)
        throw new Error("Connection ownership mismatch");
      tx.set(ref("app_connection_keys", key), {
        user_id: identity.userId,
        connection_id: id,
      });
      tx.set(ref("app_connections", id), {
        id,
        user_id: identity.userId,
        channel_id: channel.id,
        title: channel.snippet.title,
        access_token: seal(tokens.access_token!),
        refresh_token: tokens.refresh_token
          ? seal(tokens.refresh_token)
          : previous?.refresh_token || null,
        expires_at: new Date(tokens.expiry_date || Date.now() + 3500000),
        scopes,
        permissions,
        status: "active",
        created_at: previous?.created_at || new Date(),
        last_validated_at: new Date(),
      });
    });
    return Response.redirect(`${appUrl()}/dashboard?notice=connected`);
  } catch {
    return Response.redirect(`${appUrl()}/dashboard?notice=connection_failed`);
  }
}
