import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { siteAddress } from "@/lib/site-address";

export function BackToIllarin() {
  return (
    <Button asChild className="mt-14 w-fit">
      <a href={siteAddress("/browse")}>
        Browse works
        <ArrowRight aria-hidden="true" />
      </a>
    </Button>
  );
}
