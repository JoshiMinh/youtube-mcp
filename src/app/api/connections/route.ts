import { sessionIdentity } from "@/server/auth";
import { owned } from "@/server/db";
import { sameOrigin } from "@/server/security";
import { disconnect } from "@/server/accounts";
import { appUrl } from "@/server/config";
import { publicError } from "@/server/errors";
import { z } from "zod";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const i = await sessionIdentity(request.headers),
      f = await request.formData(),
      action = f.get("action");
    if (action === "revoke_connectors") {
      await owned(i.userId, async (c) => {
        await c.query(
          'UPDATE "oauthRefreshToken" SET revoked=now() WHERE "userId"=$1 AND revoked IS NULL',
          [i.userId],
        );
        await c.query('DELETE FROM "oauthAccessToken" WHERE "userId"=$1', [
          i.userId,
        ]);
        await c.query('DELETE FROM "oauthConsent" WHERE "userId"=$1', [
          i.userId,
        ]);
      });
    } else {
      const id = z.uuid().parse(f.get("connectionId"));
      if (action === "disconnect") await disconnect(i.userId, id);
      else if (action === "permissions") {
        const permissions = z
          .array(z.enum(["read", "write", "analytics"]))
          .parse(f.getAll("permissions"));
        await owned(i.userId, (c) =>
          c.query(
            "UPDATE google_connections SET permissions=$3 WHERE id=$1 AND user_id=$2",
            [id, i.userId, permissions],
          ),
        );
      }
    }
    return Response.redirect(`${appUrl()}/credentials`, 303);
  } catch (e) {
    return Response.json(publicError(e), { status: 400 });
  }
}
