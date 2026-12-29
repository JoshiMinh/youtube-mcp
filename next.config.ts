import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  async redirects() {
    // Older addresses of what is now one account page.
    return [
      ["/connect", "/account#connect"],
      ["/dashboard", "/account"],
      ["/credentials", "/account#credentials"],
      ["/usage", "/account#usage"],
    ].map(([source, destination]) => ({
      source,
      destination,
      permanent: true,
    }));
  },
  // Discovery documents that clients look for at a second address.
  async rewrites() {
    return [
      {
        source: "/.well-known/oauth-protected-resource/mcp",
        destination: "/.well-known/oauth-protected-resource",
      },
      {
        source: "/.well-known/oauth-authorization-server",
        destination: "/.well-known/oauth-authorization-server/api/auth",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            // `next dev` evaluates strings for fast refresh; production does not.
            value: `default-src 'self'; script-src 'self' 'unsafe-inline'${
              process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""
            }; style-src 'self' 'unsafe-inline'; img-src 'self' https://i.ytimg.com https://yt3.ggpht.com https://lh3.googleusercontent.com data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com`,
          },
        ],
      },
    ];
  },
};
export default config;
