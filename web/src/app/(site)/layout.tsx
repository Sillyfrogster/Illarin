import { Beacon } from "@/components/layout/Beacon";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { SiteProviders } from "./site-providers";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <SiteProviders>
      <Beacon path="/v1/visits" />
      <SiteChrome>{children}</SiteChrome>
    </SiteProviders>
  );
}
