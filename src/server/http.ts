// Shared plumbing for the route handlers.
import { auth, sessionIdentity, type Identity } from "./auth";
import { appUrl, configured } from "./config";
import { AppError, publicError } from "./errors";
import { sameOrigin } from "./security";

export const redirect = (path: string) =>
  Response.redirect(appUrl() + path, 303);

export const setupRequired = () =>
  Response.json(
    {
      error: "setup_required",
      message:
        "The operator must configure the database and Google OAuth credentials.",
    },
    { status: 503 },
  );

// A form posted from the dashboard: same origin, signed in, errors as JSON.
export function dashboardPost<P = object>(
  handle: (identity: Identity, form: FormData, params: P) => Promise<Response>,
) {
  return async (request: Request, context: { params: Promise<P> }) => {
    try {
      sameOrigin(request);
      const identity = await sessionIdentity(request.headers);
      return await handle(
        identity,
        await request.formData(),
        await context.params,
      );
    } catch (error) {
      return Response.json(publicError(error), {
        status: error instanceof AppError ? error.status : 400,
      });
    }
  };
}

// Public OAuth discovery documents, readable from any origin.
export function oauthMetadata(
  build: (
    instance: ReturnType<typeof auth>,
    options: { headers: Record<string, string> },
  ) => (request: Request) => Promise<Response>,
) {
  return (request: Request) =>
    configured()
      ? build(auth(), { headers: { "Access-Control-Allow-Origin": "*" } })(
          request,
        )
      : setupRequired();
}
