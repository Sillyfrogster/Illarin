"use client";

import { ArrowDown, ArrowUp, RefreshCw, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BareCover } from "@/components/browse/BareCover";
import { Button } from "@/components/ui/button";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/ui/sortable";
import { toast } from "@/components/ui/toast";
import { cn, focusRing } from "@/lib/cn";
import type { SetupWork, ShownItem } from "@/lib/setups";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { fill, shortName } from "@/lib/work-view";
import { FindWork } from "./FindWork";
import { Maker } from "./Maker";
import { picked, useSetup, without } from "./setup-context";
import { WriteWords } from "./WriteWords";

const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function EditWorks() {
  const { setup, write } = useSetup();
  const { items } = setup;
  const move = (from: number, to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    write({ items: next });
  };
  return (
    <Sortable
      ids={items.map(idOf)}
      labels={(id) => nameOf(items.find((one) => one.work === id))}
      onMove={move}
    >
      <ul className="m-0 list-none p-0">
        {items.map((item, at) => (
          <SortableItem className="bg-field" id={idOf(item)} key={item.work}>
            <EditRow at={at} item={item} many={items.length} onMove={move} />
          </SortableItem>
        ))}
      </ul>
    </Sortable>
  );
}

const idOf = (item: ShownItem) => item.work ?? "";

const nameOf = (item?: ShownItem) =>
  workDisplayName(item?.shown?.name ?? item?.called?.name ?? "This work");

function Head({ item }: { item: ShownItem }) {
  const { get, shown } = item;
  if (!shown) return null;
  const updated = get?.latestVersion?.recordedAt;
  return (
    <>
      <h2 className="text-name-m font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">
        <Link
          className={cn("rounded-chip text-ink hover:text-accent", focusRing)}
          href={workHref(shown.id, shown.name)}
        >
          {nameOf(item)}
        </Link>
      </h2>
      <p className="mt-1 flex flex-wrap gap-x-3 text-ui text-mute">
        <span>
          {TYPE_LABELS[shown.type]} by{" "}
          <Maker handle={shown.creator} style={shown.creatorStyle} />
        </span>
        {updated ? <span>Updated {DAY.format(new Date(updated))}</span> : null}
      </p>
    </>
  );
}

const aboutOf = (work: SetupWork) =>
  fill(work.blurb, shortName(work.name)).trim();

function Cover({ work }: { work: SetupWork }) {
  return (
    <span className="setup-cover relative block aspect-3/4 overflow-hidden rounded-control bg-inset">
      {work.cover ? (
        // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
        <img
          alt=""
          className="size-full object-cover object-top"
          loading="lazy"
          src={work.cover.url}
        />
      ) : (
        <BareCover type={work.type} words={aboutOf(work) || undefined} />
      )}
    </span>
  );
}

function EditRow({
  at,
  item,
  many,
  onMove,
}: {
  at: number;
  item: ShownItem;
  many: number;
  onMove: (from: number, to: number) => void;
}) {
  const { setup, write } = useSetup();
  const { items } = setup;
  const [swapping, setSwapping] = useState(false);
  const name = nameOf(item);
  const remove = () => {
    write({ items: without(items, item.work) });
    toast(`${name} removed`, {
      action: item.shown
        ? { label: "Undo", onClick: () => write({ items }) }
        : undefined,
    });
  };
  return (
    <div className="setup-row">
      {item.shown ? (
        <Cover work={item.shown} />
      ) : (
        <span className="setup-cover block aspect-3/4 rounded-control bg-inset" />
      )}
      <div className="setup-head min-w-0">
        {item.shown ? (
          <Head item={item} />
        ) : (
          <>
            <p className="text-name-m font-semibold tracking-[-0.02em]">
              {name}
            </p>
            <p className="mt-1 text-ui text-stop">
              It’s no longer available. Visitors see an empty place.
            </p>
          </>
        )}
      </div>
      <div className="setup-words min-w-0">
        {swapping ? (
          <FindWork
            label={`Swap ${name} for`}
            onClose={() => setSwapping(false)}
            onPick={(work) => {
              setSwapping(false);
              write({
                items: items.map((one) =>
                  one.work === item.work
                    ? { ...picked(work), words: one.words }
                    : one,
                ),
              });
            }}
            taken={items.map(idOf)}
          />
        ) : (
          <WriteWords
            label={`About ${name}`}
            onText={(words) =>
              write({
                items: items.map((one) =>
                  one.work === item.work ? { ...one, words } : one,
                ),
              })
            }
            placeholder="Why it’s here, when to use it, what to turn on"
            value={item.words}
          />
        )}
      </div>
      <div className="setup-get flex flex-wrap items-center gap-1 lg:justify-end">
        <SortableItemHandle label={`Move ${name}`} />
        <Button
          aria-label={`Move ${name} up`}
          disabled={at === 0}
          onClick={() => onMove(at, at - 1)}
          size="icon-compact"
          variant="ghost"
        >
          <ArrowUp aria-hidden="true" />
        </Button>
        <Button
          aria-label={`Move ${name} down`}
          disabled={at === many - 1}
          onClick={() => onMove(at, at + 1)}
          size="icon-compact"
          variant="ghost"
        >
          <ArrowDown aria-hidden="true" />
        </Button>
        {item.shown ? null : (
          <Button
            onClick={() => setSwapping((now) => !now)}
            size="compact"
            variant="ghost"
          >
            <RefreshCw aria-hidden="true" /> Swap
          </Button>
        )}
        <Button
          aria-label={`Remove ${name}`}
          onClick={remove}
          size="icon-compact"
          variant="ghost"
        >
          <X aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
