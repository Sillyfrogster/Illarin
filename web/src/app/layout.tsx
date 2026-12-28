import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { ArtFilters } from "@/components/art/ArtFilters";
import { AnalyticsScript } from "@/components/layout/AnalyticsScript";
import { StoredTheme } from "@/components/layout/StoredTheme";
import { Toaster } from "@/components/ui/toast";
import { FONT_VARIABLES } from "@/lib/fonts";
import { NONCE_HEADER } from "@/lib/page-policy";
import { siteAddress } from "@/lib/site-address";
import { COLOR_BOOTSTRAP_SCRIPT } from "@/lib/site-color";
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  siteOpenGraph,
  siteTwitter,
  siteUrl,
} from "@/lib/site-metadata";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: SITE_NAME, template: `%s \u00b7 ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  manifest: "/site.webmanifest",
  robots: { "max-image-preview": "large" },
  openGraph: {
    ...siteOpenGraph(),
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    url: "/",
  },
  twitter: {
    ...siteTwitter(),
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  return (
    <html lang="en" className={FONT_VARIABLES} suppressHydrationWarning>
      <head>
        <script nonce={nonce}>
          {THEME_BOOTSTRAP_SCRIPT + COLOR_BOOTSTRAP_SCRIPT}
        </script>
        <AnalyticsScript nonce={nonce} />
      </head>
      <body>
        <StoredTheme />
        <ArtFilters />
        <Providers origins={{ site: siteAddress("/") }}>{children}</Providers>
        <Toaster />
      </body>
    </html>
  );
}
