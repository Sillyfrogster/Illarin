"use client";

import { Broken } from "@/components/layout/Broken";
import { StoredTheme } from "@/components/layout/StoredTheme";
import { FONT_VARIABLES } from "@/lib/fonts";
import "./globals.css";

export default function GlobalError(props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html className={FONT_VARIABLES} lang="en" suppressHydrationWarning>
      <head>
        <title>This page didn’t load</title>
      </head>
      <body>
        <StoredTheme />
        <main>
          <Broken {...props} />
        </main>
      </body>
    </html>
  );
}
