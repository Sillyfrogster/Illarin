import Link from "next/link";
import { Shell } from "@/components/layout/Shell";
import { Button } from "@/components/ui/button";
import type { BrowseWork } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { workDisplayName } from "@/lib/work-name";
import { workHref } from "@/lib/work-url";

export function HomeOpening({ works }: { works: BrowseWork[] }) {
  return (
    <Shell
      as="section"
      className="grid items-center gap-x-16 gap-y-10 pt-8 lg:min-h-[31rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:pt-10"
    >
      <div className="flex flex-col items-start gap-6">
        <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.05] font-semibold tracking-[-0.03em] text-balance text-ink">
          Characters, worlds and presets for AI roleplay
        </h1>
        <p className="max-w-[34rem] text-lede text-pretty text-ink/80">
          Made by the people who use them. Each one downloads ready for
          SillyTavern, RisuAI or Lumiverse, and you can publish your own.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild className="h-11 px-6" variant="primary">
            <Link href="/browse">Browse works</Link>
          </Button>
          <Button asChild className="h-11 px-6">
            <Link href="/upload">Publish yours</Link>
          </Button>
        </div>
      </div>
      <ul className="m-0 grid list-none grid-cols-4 gap-2.5 p-0">
        {works.map((work) => (
          <li key={work.id}>
            <Link
              className={cn(
                "group/cover relative block aspect-3/4 overflow-hidden rounded-art bg-inset",
                focusRing,
              )}
              href={workHref(work.id, work.name)}
            >
              {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
              <img
                alt=""
                className="size-full object-cover object-top transition-transform duration-500 ease-(--ease-wipe) group-hover/cover:scale-[1.04] motion-reduce:transition-none"
                src={work.cover?.url}
              />
              <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 to-transparent px-3 pt-10 pb-2.5 text-ui font-medium text-white opacity-0 transition-opacity duration-200 group-hover/cover:opacity-100 group-focus-visible/cover:opacity-100 max-sm:sr-only">
                <span className="line-clamp-2">
                  {workDisplayName(work.name)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  );
}
