import { randomBytes, createHash } from "node:crypto";
import { auth, sessionIdentity } from "@/server/auth";
import { db } from "@/server/db";
import { googleClient } from "@/server/youtube";
import { appUrl } from "@/server/config";
import { digest, seal, sameOrigin } from "@/server/security";
import { publicError } from "@/server/errors";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const identity = await sessionIdentity(request.headers);
    const form = await request.formData();
    const mode = String(form.get("mode") || "read");
    const scope = ["https://www.googleapis.com/auth/youtube.readonly"];
    if (mode === "write")
      scope.push("https://www.googleapis.com/auth/youtube.force-ssl");
    else if (mode === "analytics")
      scope.push("https://www.googleapis.com/auth/yt-analytics.readonly");
    const state = randomBytes(32).toString("base64url"),
      verifier = randomBytes(48).toString("base64url");
    await db().query(
      "INSERT INTO google_states(state_hash,user_id,verifier,expires_at) VALUES($1,$2,$3,now()+interval '10 minutes')",
      [digest(state), identity.userId, seal(verifier)],
    );
    const url = googleClient().generateAuthUrl({
      access_type: "offline",
      prompt: "consent select_account",
      scope,
      include_granted_scopes: true,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256" as never,
    });
    return Response.redirect(url, 303);
  } catch (e) {
    return Response.json(publicError(e), { status: 400 });
  }
}
