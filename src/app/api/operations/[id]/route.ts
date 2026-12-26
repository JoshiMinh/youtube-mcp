import { sessionIdentity } from "@/server/auth";
import { sameOrigin } from "@/server/security";
import { approve } from "@/server/operations";
import { start } from "@/server/jobs";
import { appUrl } from "@/server/config";
import { publicError } from "@/server/errors";
import { z } from "zod";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const i = await sessionIdentity(request.headers),
      id = z.uuid().parse((await params).id),
      form = await request.formData();
    if (form.get("action") === "approve") {
      await approve(i.userId, id);
      return Response.redirect(`${appUrl()}/approvals/${id}`, 303);
    }
    const job = await start(i.userId, id);
    return Response.redirect(`${appUrl()}/jobs/${job.id}`, 303);
  } catch (e) {
    return Response.json(publicError(e), { status: 400 });
  }
}
