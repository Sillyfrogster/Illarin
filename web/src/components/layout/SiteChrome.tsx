import type { ReactNode } from "react";
import { UnlessClosing } from "@/components/account/Closing";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import { SkipLink } from "./SkipLink";

export function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <>
      <SkipLink />
      <SiteHeader />
      <main id="main-content">
        <UnlessClosing>{children}</UnlessClosing>
      </main>
      <SiteFooter />
    </>
  );
}
