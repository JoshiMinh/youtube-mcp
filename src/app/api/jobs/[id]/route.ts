import { sessionIdentity } from "@/server/auth";
import { sameOrigin } from "@/server/security";
import { resume, cancel } from "@/server/jobs";
import { appUrl } from "@/server/config";
import { publicError } from "@/server/errors";
import { z } from "zod";
export const maxDuration = 60;
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    sameOrigin(request);
    const i = await sessionIdentity(request.headers),
      id = z.uuid().parse((await params).id),
      form = await request.formData();
    if (form.get("action") === "cancel") await cancel(i.userId, id);
    else await resume(i.userId, id);
    return Response.redirect(`${appUrl()}/jobs/${id}`, 303);
  } catch (e) {
    return Response.json(publicError(e), { status: 400 });
  }
}
