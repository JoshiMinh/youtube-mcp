import { z } from "zod";
import { resume, cancel } from "@/server/jobs";
import { dashboardPost, redirect } from "@/server/http";

export const maxDuration = 60;
export const POST = dashboardPost<{ id: string }>(
  async ({ userId }, form, params) => {
    const id = z.uuid().parse(params.id);
    if (form.get("action") === "cancel") await cancel(userId, id);
    else
      await resume(userId, id, { skipFailed: form.get("action") === "skip" });
    return redirect(`/jobs/${id}`);
  },
);
