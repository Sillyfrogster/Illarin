import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { BrowseCard } from "@/components/browse/BrowseCard";
import { Shell } from "@/components/layout/Shell";
import type { BrowsePage, BrowseType } from "@/lib/api/query";
import { buildBrowseHref } from "@/lib/browse-url";
import { cn, focusRing } from "@/lib/cn";
import { TYPE_PLURALS } from "@/lib/work-types";
import { HEADING } from "./heading";

const MEANING: Record<BrowseType, string> = {
  character:
    "Someone to talk to, with their own voice, history and ways to begin.",
  lorebook:
    "The places, people and rules of a world. The AI is told about each one when the chat mentions it.",
  preset:
    "The instructions behind the writing. A preset changes how long, how vivid and in what style the AI replies.",
  theme: "A new look for the app you chat in.",
  extension: "Something your app could not do before.",
  pack: "Characters and extras for Lumiverse, in one download.",
};

export function HomeTypes({
  leaveOut,
  lists,
}: {
  leaveOut: Set<string>;
  lists: { type: BrowseType; page: BrowsePage }[];
}) {
  return lists.map(({ page, type }) => (
    <Shell
      as="section"
      className="grid gap-x-12 gap-y-6 pt-chapter lg:grid-cols-[17rem_minmax(0,1fr)]"
      key={type}
    >
      <div className="flex flex-col items-start gap-3">
        <h2 className={HEADING}>{TYPE_PLURALS[type]}</h2>
        <p className="text-article text-pretty text-ink/75">{MEANING[type]}</p>
        <Link
          className={cn(
            "group/all mt-1 flex items-center gap-1.5 rounded-chip text-ui font-medium text-accent hover:text-ink",
            focusRing,
          )}
          href={buildBrowseHref({ type })}
        >
          See all {page.total}
          <ArrowRight
            aria-hidden="true"
            className="size-4 transition-transform duration-150 group-hover/all:translate-x-0.5"
          />
        </Link>
      </div>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-5 gap-y-8 p-0 sm:grid-cols-4">
        {page.items
          .filter((work) => !leaveOut.has(work.id))
          .sort((a, b) => Number(!a.cover) - Number(!b.cover))
          .slice(0, 4)
          .map((work) => (
            <BrowseCard
              key={work.id}
              preference={page.nsfwPreference}
              work={work}
            />
          ))}
      </ul>
    </Shell>
  ));
}
