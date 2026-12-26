import { auth } from "@/server/auth";
import { configured } from "@/server/config";
import { setupRequired } from "@/server/http";

export const runtime = "nodejs";
function handle(request: Request) {
  return configured() ? auth().handler(request) : setupRequired();
}
export const GET = handle;
export const POST = handle;
