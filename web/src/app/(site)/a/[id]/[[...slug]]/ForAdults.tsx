"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Doorway } from "@/components/account/Doorway";
import { TALL } from "@/components/account/fields";
import { Button } from "@/components/ui/button";
import type { BrowseType } from "@/lib/api/query";
import { writeWorkReveal } from "@/lib/nsfw-preference";
import { uploadCovers } from "@/lib/popular-works";
import { useAnswerAge } from "@/lib/use-answer-age";
import { TYPE_LABELS, TYPE_PLURALS } from "@/lib/work-types";

// ForAdults is what an adult work's address opens for someone who said they are under 18
export function ForAdults({ id, type }: { id: string; type: BrowseType }) {
  const { answer, pending } = useAnswerAge();
  const { data: covers = [] } = useQuery({
    queryFn: () => uploadCovers(),
    queryKey: ["works", "popular-covers"],
    staleTime: Number.POSITIVE_INFINITY,
  });
  return (
    <Doorway
      covers={covers}
      line="Adult works are hidden from you now."
      title={`This ${TYPE_LABELS[type].toLowerCase()} is for people 18 and older`}
    >
      <Button
        render={<Link href={`/browse?type=${type}`} />}
        className={TALL}
        variant="primary"
      >
        Browse {TYPE_PLURALS[type].toLowerCase()}
      </Button>
      <Button
        className={TALL}
        loading={pending}
        onClick={() => {
          writeWorkReveal(id);
          answer("yes");
        }}
        variant="ghost"
      >
        I&rsquo;m 18 or older
      </Button>
    </Doorway>
  );
}
