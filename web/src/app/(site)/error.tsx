"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { DeadEnd } from "@/components/ui/dead-end";
import { usePageFailure } from "@/lib/use-page-failure";

export default function SiteError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <DeadEnd
      heading="This page could not load"
      line="Illarin could not load this page. Try again."
      note={usePageFailure(error)}
    >
      <Button onClick={retry} variant="primary">
        Try again
      </Button>
      <Button asChild variant="ghost">
        <Link href="/browse">Browse</Link>
      </Button>
    </DeadEnd>
  );
}
