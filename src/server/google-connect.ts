// The YouTube consent flow: separate from sign-in, with its own tokens.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { atomic, create, get, getOwned, ref } from "./store";
import { googleClient } from "./youtube";
import { digest, seal, unseal } from "./security";
import { reserve } from "./quota";

const scope = (name: string) => `https://www.googleapis.com/auth/${name}`;

export async function consentUrl(userId: string, mode: string) {
  const scopes = [scope("youtube.readonly")];
  if (mode === "write") scopes.push(scope("youtube.force-ssl"));
  else if (mode === "analytics") scopes.push(scope("yt-analytics.readonly"));
  const state = randomBytes(32).toString("base64url"),
    verifier = randomBytes(48).toString("base64url");
  await create(
    "app_google_states",
    {
      user_id: userId,
      verifier: seal(verifier),
      expires_at: new Date(Date.now() + 600000),
    },
    digest(state),
  );
  return googleClient().generateAuthUrl({
    access_type: "offline",
    prompt: "consent select_account",
    scope: scopes,
    include_granted_scopes: true,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256" as never,
  });
}

// Each state value works once, for the user who started the flow.
function takeState(userId: string, state: string) {
  return atomic(async (tx) => {
    const record = await getOwned(
      "app_google_states",
      digest(state),
      userId,
      tx,
    );
    if (new Date(record.expires_at).getTime() <= Date.now())
      throw new Error("Expired OAuth state");
    tx.delete(ref("app_google_states", record.id));
    return record;
  });
}

export async function connectChannel(
  userId: string,
  state: string,
  code: string,
) {
  const { verifier } = await takeState(userId, state);
  const { tokens } = await googleClient().getToken({
    code,
    codeVerifier: unseal(verifier),
  });
  if (!tokens.access_token) throw new Error("Missing token");
  await reserve(userId, "general", 1, "channels.GET");
  const response = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(10000),
    },
  );
  const data = await response.json();
  const channel = data.items?.[0];
  if (!response.ok || !channel)
    throw new Error(
      data.error?.errors?.[0]?.reason || "No YouTube channel on this account",
    );
  const scopes = (tokens.scope || "").split(" ");
  const granted = (name: string) => scopes.some((s) => s.endsWith(name));
  const permissions = [
    "read",
    ...(granted("youtube.force-ssl") ? ["write"] : []),
    ...(granted("yt-analytics.readonly") ? ["analytics"] : []),
  ];
  const key = digest({ userId, channelId: channel.id });
  await atomic(async (tx) => {
    const mapping = await get("app_connection_keys", key, tx),
      id = mapping?.connection_id || randomUUID();
    const previous = await get("app_connections", id, tx);
    if (previous && previous.user_id !== userId)
      throw new Error("Connection ownership mismatch");
    tx.set(ref("app_connection_keys", key), {
      user_id: userId,
      connection_id: id,
    });
    tx.set(ref("app_connections", id), {
      id,
      user_id: userId,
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
}
