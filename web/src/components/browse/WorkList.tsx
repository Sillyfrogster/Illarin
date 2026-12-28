import { useState } from "react";
import type { BrowseType, BrowseWork, NsfwPreference } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { cameBack } from "@/lib/cover-return";
import { BrowseCard } from "./BrowseCard";
import { Listing, Screen } from "./Listing";

export type Form = "covers" | "listings" | "screens";

export const FORMS: Record<BrowseType, Form> = {
  character: "covers",
  extension: "listings",
  lorebook: "covers",
  pack: "listings",
  preset: "listings",
  theme: "screens",
};

export const FORM_GRIDS: Record<Form, string> = {
  covers:
    "grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-5 xl:grid-cols-5",
  listings: "gap-x-12 gap-y-9 lg:grid-cols-2",
  screens: "items-start gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3",
};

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
        if (form === "screens" && work.photos)
          return (
            <Screen
              eager={eager}
              key={work.id}
              photos={work.photos}
              preference={preference}
              work={work}
            />
          );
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
            work={work}
          />
        );
      })}
    </ul>
  );
}
