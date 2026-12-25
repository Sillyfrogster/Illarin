import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://localhost:8080";

/** Leaves oversized-upload refusal to the API. */
const uploadBodyCeiling = "52mb";

/** Keeps account and connection credentials out of request logs, under the old paths too until their aliases go. */
const privateRequestPaths = [
  /^\/(?:connect|link)(?:\?|$)/,
  /^\/(?:verify-email|reset-password)(?:\/|\?|$)/,
  /^\/(?:api\/)?v1\/auth\/discord\/callback(?:\/|\?|$)/,
  /^\/api\/v1\/(?:connect|link)\/requests\/[^/]+/,
  /^\/api\/v1\/(?:connect|link)\/authorizations\/[^/]+/,
];

const nextConfig: NextConfig = {
  distDir: process.env.WEB_DIST_DIR ?? ".next",
  experimental: { proxyClientMaxBodySize: uploadBodyCeiling },
  images: { unoptimized: true },
  // Next puts the link tags in the body for link readers it doesn't know
  htmlLimitedBots: /.*/,
  output: "standalone",
  deploymentId: process.env.ILLARIN_VERSION,
  logging: {
    incomingRequests: {
      ignore: privateRequestPaths,
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/garden/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/link", destination: "/connect", permanent: false },
      { source: "/site-card.png", destination: "/card.jpg", permanent: true },
      {
        source: "/:page(a|blog)/:id/card.png",
        destination: "/:page/:id/card.jpg",
        permanent: true,
      },
      {
        source: "/:profile/card.png",
        destination: "/:profile/card.jpg",
        permanent: true,
      },
      { source: "/publication", destination: "/staff/blog", permanent: true },
      { source: "/admin/blog", destination: "/staff/blog", permanent: true },
      { source: "/admin/blog/:id", destination: "/posts/:id", permanent: true },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
