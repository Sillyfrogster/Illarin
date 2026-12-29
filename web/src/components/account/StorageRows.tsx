"use client";

import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, useState } from "react";
import { BareCover } from "@/components/browse/BareCover";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  AccountStorage,
  StorageCover,
  StorageWork,
} from "@/lib/api/shapes";
import { cn, focusRing } from "@/lib/cn";
import { remainingDeletionWindow } from "@/lib/deletion-window";
import { fileWeight } from "@/lib/file-weight";
import { fittedTreemap, type Tile } from "@/lib/treemap";
import { PHONE_WIDTH, useMediaQuery } from "@/lib/use-media-query";
import { workDisplayName } from "@/lib/work-name";
import { workHref } from "@/lib/work-url";
import { ask } from "./request";
import { RowAction, SettingsRow, SettingsSection } from "./SettingsRow";

async function readStorage() {
  const answer = await ask<AccountStorage>("GET", "/v1/account/storage");
  if (answer.trouble) throw new Error(answer.trouble.error);
  return answer.data;
}

const many = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? "" : "s"}`;

const holds = (work: StorageWork) =>
  work.recoverableUntil
    ? `Deleted, ${remainingDeletionWindow(work.recoverableUntil)}`
    : [
        work.pictures ? many(work.pictures, "picture") : "",
        work.files ? many(work.files, "file") : "",
      ]
        .filter(Boolean)
        .join(", ");

export function StorageRows({ handle }: { handle: string }) {
  const { data, isError, refetch } = useQuery({
    queryFn: readStorage,
    queryKey: ["account", "storage"],
    retry: 1,
  });
  return (
    <SettingsSection id="storage" title="Storage">
      {data ? (
        <Storage handle={handle} storage={data} />
      ) : isError ? (
        <SettingsRow
          action={
            <RowAction about="Storage" onClick={() => void refetch()}>
              Try again
            </RowAction>
          }
          label="Your works"
          value="Your storage didn’t load."
        />
      ) : (
        <div className="mt-2 grid gap-5">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-3" />
          <Skeleton className="storage-map" />
        </div>
      )}
    </SettingsSection>
  );
}

function Storage({
  handle,
  storage: { limitBytes, usedBytes, works },
}: {
  handle: string;
  storage: AccountStorage;
}) {
  const [at, setAt] = useState<string>();
  const [listed, setListed] = useState(false);
  const over = limitBytes !== undefined && usedBytes > limitBytes;
  const picked = works.find((work) => work.id === at);
  return (
    <div className="mt-2 grid gap-5">
      <div className="relative">
        <p className="text-title font-semibold tracking-[-0.03em] text-ink">
          {limitBytes === undefined
            ? `${fileWeight(usedBytes)} used`
            : over
              ? `${fileWeight(usedBytes - limitBytes)} over`
              : `${fileWeight(limitBytes - usedBytes)} left`}
        </p>
        {limitBytes === undefined ? null : (
          <p className="text-ui text-mute">
            {usedBytes
              ? `${fileWeight(usedBytes)} of ${fileWeight(limitBytes)} used`
              : "Nothing used yet"}
            {over ? ". Nothing is removed, but you can’t add more." : ""}
          </p>
        )}
        {picked ? (
          <p
            aria-hidden="true"
            className="absolute right-0 bottom-0 max-w-1/2 text-right text-ui text-mute max-md:hidden"
          >
            <b className="block truncate font-semibold text-ink">
              {workDisplayName(picked.name)}
            </b>
            {fileWeight(picked.bytes)}, {holds(picked)}
          </p>
        ) : null}
      </div>
      {limitBytes === undefined ? null : (
        <Meter at={at} limit={limitBytes} used={usedBytes} works={works} />
      )}
      {works.length ? (
        <StorageMap
          handle={handle}
          onAt={setAt}
          onRest={() => setListed(true)}
          works={works}
        />
      ) : null}
      {works.length > 1 ? (
        <Collapsible onOpenChange={setListed} open={listed}>
          <CollapsibleTrigger
            render={<Button className="-ml-4" variant="ghost" />}
          >
            {listed ? "Hide the list" : `List all ${works.length} works`}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <StorageList handle={handle} works={works} />
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}

function Meter({
  at,
  limit,
  used,
  works,
}: {
  at?: string;
  limit: number;
  used: number;
  works: StorageWork[];
}) {
  const whole = Math.max(limit, used);
  const share = (bytes: number) => `${(bytes / whole) * 100}%`;
  const index = works.findIndex((work) => work.id === at);
  const before = works
    .slice(0, Math.max(0, index))
    .reduce((sum, work) => sum + work.bytes, 0);
  return (
    <div
      aria-hidden="true"
      className="storage-meter"
      data-over={used > limit}
      data-picking={index >= 0}
    >
      {used ? (
        <span className="storage-used" style={{ width: share(used) }} />
      ) : null}
      {index >= 0 ? (
        <span
          className="storage-picked"
          style={{ left: share(before), width: share(works[index].bytes) }}
        />
      ) : null}
    </div>
  );
}

const placed = (tile: Tile, index: number) =>
  ({
    "--n": index,
    height: `${tile.height}%`,
    left: `${tile.left}%`,
    top: `${tile.top}%`,
    width: `${tile.width}%`,
  }) as CSSProperties;

function StorageMap({
  handle,
  onAt,
  onRest,
  works,
}: {
  handle: string;
  onAt: (id?: string) => void;
  onRest: () => void;
  works: StorageWork[];
}) {
  const phone = useMediaQuery(PHONE_WIDTH);
  const aspect = phone ? 0.8 : 2;
  const { rest, tiles } = fittedTreemap(
    works.map((work) => work.bytes),
    aspect,
    0.08,
  );
  const shown = works.slice(0, tiles.length);
  const others = works.slice(tiles.length);
  const othersWeight = fileWeight(
    others.reduce((sum, work) => sum + work.bytes, 0),
  );
  return (
    <ul
      className="storage-map"
      data-one={tiles.length === 1 && !rest}
      onPointerLeave={() => onAt()}
    >
      {shown.map((work, index) => {
        const name = workDisplayName(work.name);
        const size = fileWeight(work.bytes);
        return (
          <li key={work.id} style={placed(tiles[index], index)}>
            <Link
              aria-label={`${name}, ${size}, ${holds(work)}`}
              className={cn("storage-tile", focusRing)}
              data-bare={!work.cover}
              href={hrefOf(work, handle)}
              onBlur={() => onAt()}
              onFocus={() => onAt(work.id)}
              onPointerEnter={() => onAt(work.id)}
            >
              <Face sizes={tileSizes(work, tiles[index], aspect)} work={work} />
              <span className="storage-said">
                <span className="storage-name">{name}</span>
                <span>{size}</span>
              </span>
            </Link>
          </li>
        );
      })}
      {rest ? (
        <li style={placed(rest, tiles.length)}>
          <button
            aria-label={`${many(others.length, "smaller work")}, ${othersWeight}. List them`}
            className={cn("storage-tile storage-rest", focusRing)}
            onClick={onRest}
            onPointerEnter={() => onAt()}
            type="button"
          >
            +{others.length}
            <span className="storage-said">{othersWeight}</span>
          </button>
        </li>
      ) : null}
    </ul>
  );
}

const widthWithin = ({ height, width }: StorageCover, most: number) =>
  Math.round(width * Math.min(1, most / Math.max(width, height)));

// a cropped cover is drawn wider than its tile
function tileSizes(work: StorageWork, tile: Tile, aspect: number) {
  if (!work.cover) return "";
  const shape = work.cover.width / work.cover.height;
  const share = Math.max(tile.width, (tile.height / aspect) * shape);
  return `(min-width: 768px) ${Math.ceil(share * 7.68)}px, ${Math.ceil(share)}vw`;
}

const thumbSizes = ({ cover }: StorageWork) =>
  cover ? `${Math.ceil(40 * Math.max(1, cover.width / cover.height))}px` : "";

// deleted works are restored from the profile
const hrefOf = (work: StorageWork, handle: string) =>
  work.recoverableUntil ? `/@${handle}` : workHref(work.id, work.name);

function Face({ sizes, work }: { sizes: string; work: StorageWork }) {
  if (work.recoverableUntil)
    return (
      <span className="absolute inset-0 grid place-items-center bg-inset text-mute">
        <Trash2 aria-hidden="true" className="size-5" />
      </span>
    );
  return work.cover ? (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img
      alt=""
      loading="lazy"
      sizes={sizes}
      src={work.cover.url}
      srcSet={`${work.cover.thumbUrl} ${widthWithin(work.cover, 160)}w, ${work.cover.url} ${widthWithin(work.cover, 640)}w`}
    />
  ) : (
    <BareCover type={work.type} />
  );
}

function StorageList({
  handle,
  works,
}: {
  handle: string;
  works: StorageWork[];
}) {
  return (
    <ul className="m-0 mt-2 grid list-none grid-cols-1 p-0">
      {works.map((work) => (
        <li key={work.id}>
          <Link
            className={cn(
              "-mx-3 flex items-center gap-4 rounded-control px-3 py-2 hover:bg-fill",
              focusRing,
            )}
            href={hrefOf(work, handle)}
          >
            <span className="storage-thumb">
              <Face sizes={thumbSizes(work)} work={work} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ui font-medium text-ink">
                {workDisplayName(work.name)}
              </span>
              <span className="block text-meta text-mute">{holds(work)}</span>
            </span>
            <span className="text-ui text-ink tabular-nums">
              {fileWeight(work.bytes)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
