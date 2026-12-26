import { consentUrl } from "@/server/google-connect";
import { dashboardPost } from "@/server/http";

export const POST = dashboardPost(async ({ userId }, form) =>
  Response.redirect(
    await consentUrl(userId, String(form.get("mode") || "read")),
    303,
  ),
);
