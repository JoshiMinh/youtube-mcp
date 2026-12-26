import { auth } from "@/server/auth";
import { configured } from "@/server/config";
export const runtime = "nodejs";
function handle(request: Request) {
  if (!configured())
    return Response.json(
      {
        error: "setup_required",
        message:
          "The operator must configure the database and Google OAuth credentials.",
      },
      { status: 503 },
    );
  return auth().handler(request);
}
export const GET = handle;
export const POST = handle;
