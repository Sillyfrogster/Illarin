import type { Metadata } from "next";
import { Missing } from "@/components/layout/Missing";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { SiteProviders } from "./(site)/site-providers";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <SiteProviders>
      <SiteChrome>
        <Missing />
      </SiteChrome>
    </SiteProviders>
  );
}
