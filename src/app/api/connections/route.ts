import { sessionIdentity } from "@/server/auth";
import { atomic, getOwned, ref } from "@/server/store";
import { sameOrigin } from "@/server/security";
import { disconnect, revokeConnectors, deleteAccount } from "@/server/accounts";
import { appUrl } from "@/server/config";
import { publicError } from "@/server/errors";
import { z } from "zod";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const i = await sessionIdentity(request.headers),
      f = await request.formData(),
      action = f.get("action");
    if (action === "revoke_connectors") await revokeConnectors(i.userId);
    else if (action === "delete_account") {
      if (f.get("confirmation") !== "DELETE")
        return Response.json(
          { error: "confirmation_required" },
          { status: 400 },
        );
      await deleteAccount(i.userId);
      return Response.redirect(appUrl() + "/sign-in", 303);
    } else {
      const id = z.uuid().parse(f.get("connectionId"));
      if (action === "disconnect") await disconnect(i.userId, id);
      else if (action === "permissions") {
        const permissions = z
          .array(z.enum(["read", "write", "analytics"]))
          .parse(f.getAll("permissions"));
        await atomic(async (tx) => {
          await getOwned("app_connections", id, i.userId, tx);
          tx.update(ref("app_connections", id), { permissions });
        });
      }
    }
    return Response.redirect(appUrl() + "/credentials", 303);
  } catch (error) {
    return Response.json(publicError(error), { status: 400 });
  }
}
