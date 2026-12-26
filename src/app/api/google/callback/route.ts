import { sessionIdentity } from "@/server/auth";
import { connectChannel } from "@/server/google-connect";
import { redirect } from "@/server/http";

export async function GET(request: Request) {
  const done = (notice: string) => redirect(`/dashboard?notice=${notice}`);
  try {
    const { userId } = await sessionIdentity(request.headers),
      query = new URL(request.url).searchParams;
    if (query.has("error")) return done("google_denied");
    const state = query.get("state"),
      code = query.get("code");
    if (!state || !code) throw new Error("Missing OAuth response");
    await connectChannel(userId, state, code);
    return done("connected");
  } catch (error) {
    // The message only: request objects on these errors can carry tokens.
    console.error(
      "Google connection failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return done("connection_failed");
  }
}
