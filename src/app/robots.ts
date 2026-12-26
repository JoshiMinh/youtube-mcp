import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/docs", "/tools", "/connect"],
      disallow: [
        "/api/",
        "/dashboard",
        "/credentials",
        "/usage",
        "/approvals/",
        "/jobs/",
      ],
    },
  };
}
