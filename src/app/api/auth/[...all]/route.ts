import { auth, isOwner } from "@/server/auth";
import { configured } from "@/server/config";
import { setupRequired } from "@/server/http";

export const runtime = "nodejs";
async function handle(request: Request) {
  if (!configured()) return setupRequired();
  const service = auth();
  const path = new URL(request.url).pathname;
  if (path.endsWith("/oauth2/authorize") || path.endsWith("/oauth2/consent")) {
    const session = await service.api.getSession({ headers: request.headers });
    if (
      session &&
      (!session.user.emailVerified || !isOwner(session.user.email))
    )
      return Response.json({ error: "access_denied" }, { status: 403 });
  }
  return service.handler(request);
}
export const GET = handle;
export const POST = handle;
