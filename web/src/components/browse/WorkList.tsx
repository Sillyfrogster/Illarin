import { useState } from "react";
import type { BrowseType, BrowseWork, NsfwPreference } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { cameBack } from "@/lib/cover-return";
import { BrowseCard } from "./BrowseCard";
import { Listing } from "./Listing";

export type Form = "covers" | "listings";

export const FORMS: Record<BrowseType, Form> = {
  character: "covers",
  extension: "listings",
  lorebook: "covers",
  pack: "listings",
  preset: "listings",
  theme: "covers",
};

export const FORM_GRIDS: Record<Form, string> = {
  covers:
    "grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-5 xl:grid-cols-5",
  listings: "gap-x-12 gap-y-9 lg:grid-cols-2",
};

// a theme uploaded without a cover shows Illarin's photo of it
function covered(work: BrowseWork): BrowseWork {
  const photo = work.photos?.find((one) => one.device === "phone");
  if (work.cover || !photo) return work;
  const { height, smallUrl, width } = photo;
  return { ...work, cover: { height, url: smallUrl, width } };
}

// search results have no kind, so they are all laid out by their words
export function WorkList({
  preference,
  type,
  works,
}: {
  preference: NsfwPreference;
  type?: BrowseType;
  works: BrowseWork[];
}) {
  const [back] = useState(cameBack);
  const form = type ? FORMS[type] : "listings";
  return (
    <ul
      className={cn("work-list m-0 grid list-none p-0", FORM_GRIDS[form])}
      data-back={back}
      data-form={form}
    >
      {works.map((work, index) => {
        const eager = index < 6;
        if (form !== "covers")
          return (
            <Listing
              eager={eager}
              key={work.id}
              preference={preference}
              work={work}
            />
          );
        return (
          <BrowseCard
            eager={eager}
            key={work.id}
            preference={preference}
            work={covered(work)}
          />
        );
      })}
    </ul>
  );
}
