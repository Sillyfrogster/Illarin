import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Shell } from "@/components/layout/Shell";
import { BLOG_HOME } from "@/lib/blog-paths";
import { cn, focusRing } from "@/lib/cn";
import { UNPUBLISHED_MESSAGE } from "@/lib/post-unpublishing";
import { titleClasses } from "./post-title";

export function Unpublished({ explanation }: { explanation: string }) {
  return (
    <Shell className="pt-3 pb-chapter">
      <Link
        className={cn(
          "-ml-1 inline-flex min-h-control items-center gap-2 rounded-chip px-1 text-ui font-medium text-mute hover:text-ink",
          focusRing,
        )}
        href={BLOG_HOME}
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Blog
      </Link>
      <h1
        className={cn(titleClasses(UNPUBLISHED_MESSAGE), "mt-10 max-w-[18ch]")}
      >
        {UNPUBLISHED_MESSAGE}
      </h1>
      {explanation ? (
        <p className="mt-6 max-w-[44rem] text-lede leading-relaxed text-pretty text-ink/80 [overflow-wrap:anywhere]">
          {explanation}
        </p>
      ) : null}
    </Shell>
  );
}
