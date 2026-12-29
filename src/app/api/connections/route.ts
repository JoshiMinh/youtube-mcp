import { z } from "zod";
import { atomic, getOwned, ref } from "@/server/store";
import { disconnect, revokeConnectors, deleteAccount } from "@/server/accounts";
import { dashboardPost, redirect } from "@/server/http";

export const POST = dashboardPost(async ({ userId }, form) => {
  const action = form.get("action");
  if (action === "revoke_connectors") await revokeConnectors(userId);
  else if (action === "delete_account") {
    if (form.get("confirmation") !== "DELETE")
      return Response.json({ error: "confirmation_required" }, { status: 400 });
    await deleteAccount(userId);
    return redirect("/sign-in");
  } else {
    const id = z.uuid().parse(form.get("connectionId"));
    if (action === "disconnect") await disconnect(userId, id);
    else if (action === "permissions") {
      const permissions = z
        .array(z.enum(["read", "write", "analytics"]))
        .parse(form.getAll("permissions"));
      await atomic(async (tx) => {
        await getOwned("app_connections", id, userId, tx);
        tx.update(ref("app_connections", id), { permissions });
      });
    }
  }
  return redirect("/account#credentials");
});
