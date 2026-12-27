"use client";

import { useState } from "react";
import { BrowseCard } from "@/components/browse/BrowseCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RichText } from "@/components/ui/RichText";
import { cn, focusRing } from "@/lib/cn";
import type { ShownItem } from "@/lib/setups";
import { workDisplayName } from "@/lib/work-name";
import { fill, shortName } from "@/lib/work-view";
import { GetOne } from "./Get";
import { plainWords } from "./plain";
import { useSetup } from "./setup-context";

const SHOWN = 130;

export function Works() {
  const { setup } = useSetup();
  return (
    <ul className="setup-grid">
      {setup.items.map((item, at) =>
        item.shown ? (
          <BrowseCard
            foot={<GetOne item={item} />}
            key={item.work}
            mixed
            preference={setup.preference}
            words={wordsOf(item)}
            work={item.shown}
          />
        ) : (
          <li key={item.work ?? at}>
            <p className="grid aspect-3/4 place-items-center rounded-control bg-inset p-5 text-center text-ui text-mute">
              No longer available
            </p>
            {setup.isOwner && item.called ? (
              <p className="mt-3 text-ui text-mute">
                This was {workDisplayName(item.called.name)}. Only you see its
                name.
              </p>
            ) : null}
          </li>
        ),
      )}
    </ul>
  );
}

function wordsOf(item: ShownItem) {
  if (item.words.trim()) return <Words item={item} />;
  const { shown } = item;
  const about = shown?.cover
    ? fill(shown.blurb, shortName(shown.name)).trim()
    : "";
  return about.length > 8 ? (
    <p className="mt-2.5 line-clamp-4 text-ui leading-normal text-mute">
      {about}
    </p>
  ) : undefined;
}

function Words({ item }: { item: ShownItem }) {
  const [open, setOpen] = useState(false);
  const { shown } = item;
  const start = plainWords(item.words);
  const more =
    start.length > SHOWN || item.words.trim().length > start.length + 24;
  if (!shown) return null;
  const name = workDisplayName(shown.name);
  return (
    <div className="mt-2.5">
      <p className="line-clamp-4 text-ui leading-normal text-ink/90">{start}</p>
      {more ? (
        <button
          className={cn(
            "relative z-2 mt-1 cursor-pointer rounded-chip text-ui font-semibold text-accent hover:underline",
            focusRing,
          )}
          onClick={() => setOpen(true)}
          type="button"
        >
          Read more<span className="sr-only"> about {name}</span>
        </button>
      ) : null}
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="max-w-2xl">
          <div className="overflow-y-auto p-6 sm:p-8">
            <DialogTitle className="pr-10 text-title font-semibold tracking-[-0.015em]">
              {name}
            </DialogTitle>
            <RichText
              className="setup-reading mt-5 text-ink/90"
              text={item.words}
            />
            <Button className="mt-7" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
