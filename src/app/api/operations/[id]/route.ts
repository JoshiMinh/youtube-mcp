import { z } from "zod";
import { approve } from "@/server/operations";
import { start } from "@/server/jobs";
import { dashboardPost, redirect } from "@/server/http";

export const POST = dashboardPost<{ id: string }>(
  async ({ userId }, form, params) => {
    const id = z.uuid().parse(params.id);
    if (form.get("action") === "approve") {
      await approve(userId, id);
      return redirect(`/approvals/${id}`);
    }
    return redirect(`/jobs/${(await start(userId, id)).id}`);
  },
);
