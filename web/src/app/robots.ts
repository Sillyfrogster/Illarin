import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-metadata";

export const dynamic = "force-dynamic";

export function buildRobots(origin: string): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/download/",
        "/link",
        "/settings",
        "/welcome",
        "/upload",
        "/sign-in",
        "/sign-up",
        "/verify-email",
        "/forgot-password",
        "/reset-password",
      ],
    },
    sitemap: [
      new URL("/sitemap.xml", origin).href,
      new URL("/blog/sitemap.xml", origin).href,
    ],
  };
}

export default function robots(): MetadataRoute.Robots {
  return buildRobots(siteUrl);
}
