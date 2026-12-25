import { Missing } from "@/components/layout/Missing";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { SiteProviders } from "./(site)/site-providers";

export default function NotFound() {
  return (
    <SiteProviders>
      <SiteChrome>
        <Missing />
      </SiteChrome>
    </SiteProviders>
  );
}
