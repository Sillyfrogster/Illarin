"use client";

import {
  ArrowLeft,
  ArrowRight,
  Download,
  Ellipsis,
  FileX2,
  X,
} from "lucide-react";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { useOwner } from "@/components/owner/owner-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import {
  fetchPreservedData,
  filePictureUrl,
  type ImageSetContent,
  type PreservedData,
} from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { movedTo } from "@/lib/item-list";
import { FilePictures, FROM_FILE } from "./FilePictures";
import type { PartFormProps } from "./PartForm";
import { shapeOf, tileButton, useLanding, useSliding } from "./use-landing";
import { AddPictures, usePictures } from "./use-pictures";

const IN_GALLERY = "application/x-illarin-gallery-picture";

type Picture = ImageSetContent["images"][number];
type Spot = { at: number; height: number; x: number; y: number };

const inOrder = (one: PreservedData, other: PreservedData) =>
  Number(!one.picture?.width) - Number(!other.picture?.width) ||
  one.name.localeCompare(other.name, "en", { numeric: true });

function spotFor(event: DragEvent<HTMLElement>): Spot {
  const { clientX: x, clientY: y, currentTarget } = event;
  const wall = currentTarget.getBoundingClientRect();
  const tiles = [
    ...currentTarget.querySelectorAll<HTMLElement>("[data-picture]"),
  ].map((tile) => tile.getBoundingClientRect());
  const row = tiles.findLast((tile) => tile.top <= y)?.top ?? tiles[0]?.top;
  const found = tiles.findIndex(
    (tile) =>
      tile.top > row || (tile.top === row && x < tile.left + tile.width / 2),
  );
  const at = found < 0 ? tiles.length : found;
  const next = tiles[at]?.top === row ? tiles[at] : undefined;
  const beside = next ?? tiles[at - 1];
  return {
    at,
    height: beside?.height ?? 0,
    x: beside ? (next ? next.left - 7 : beside.right + 5) - wall.left : 0,
    y: beside ? beside.top - wall.top : 0,
  };
}

export function GalleryForm({
  content: { images },
  onChange,
}: PartFormProps<ImageSetContent>) {
  const { addFromFile, work } = useOwner();
  const { add, adding, whole } = usePictures("gallery", (added) =>
    onChange(
      { images: [...images, ...added.map((mediaId) => ({ mediaId }))] },
      "add",
    ),
  );
  const ids = images.map((one) => one.mediaId);
  const [held, setHeld] = useState<PreservedData[]>([]);
  const [coming, setComing] = useState<string[]>([]);
  const [carrying, setCarrying] = useState(false);
  const [over, setOver] = useState(false);
  const [spot, setSpot] = useState<Spot>();
  const [said, setSaid] = useState("");
  const { form, land, tray } = useLanding(ids);
  const wall = useRef<HTMLUListElement>(null);
  const addTile = useRef<HTMLButtonElement>(null);
  useSliding(wall, ids.join());
  const latest = useRef({ images, onChange });
  latest.current = { images, onChange };
  const holdsFiles = work.type === "character";
  useEffect(() => {
    if (!holdsFiles) return;
    void fetchPreservedData(work.id).then((all) =>
      setHeld(all.filter((one) => one.picture).sort(inOrder)),
    );
  }, [holdsFiles, work.id]);
  const left = held.filter(
    ({ picture }) => !picture?.mediaId || !ids.includes(picture.mediaId),
  );

  async function take(one: PreservedData, from: () => DOMRect, at?: number) {
    if (!one.picture || coming.includes(one.picture.digest)) return;
    const { digest } = one.picture;
    const place = left.indexOf(one);
    setComing((now) => [...now, digest]);
    setSaid(`Adding ${one.label}`);
    try {
      const mediaId = one.picture.mediaId ?? (await addFromFile(one.name));
      setHeld((now) =>
        now.map((other) =>
          other.picture?.digest === digest
            ? { ...other, picture: { ...other.picture, mediaId } }
            : other,
        ),
      );
      land(mediaId, from());
      const { images, onChange } = latest.current;
      const to = at ?? images.length;
      onChange(
        { images: [...images.slice(0, to), { mediaId }, ...images.slice(to)] },
        `add ${mediaId}`,
      );
      setSaid(`Added ${one.label} to the gallery`);
      focusNear(tray.current, place);
    } catch (error) {
      setSaid("");
      toast.error(
        error instanceof Error
          ? error.message
          : "The picture wasn’t added. Try again.",
      );
    }
    setComing((now) => now.filter((other) => other !== digest));
  }

  const focusNear = (list: HTMLElement | null, at: number) =>
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const near = tileButton(list, at) ?? addTile.current;
      near?.focus({ preventScroll: true });
    });
  function move(from: number, to: number) {
    if (to === from) return;
    onChange({ images: movedTo(images, from, to) }, `move ${ids[from]}`);
    setSaid(`Picture ${to + 1} of ${ids.length}`);
  }
  const change = (at: number, part: Partial<Picture>) =>
    onChange(
      {
        images: images.map((one, other) =>
          other === at ? { ...one, ...part } : one,
        ),
      },
      `${ids[at]} ${Object.keys(part)}`,
    );

  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setOver(false);
    setSpot(undefined);
    setCarrying(false);
    const { at } = spotFor(event);
    const { clientX, clientY, dataTransfer } = event;
    const from = ids.indexOf(dataTransfer.getData(IN_GALLERY));
    if (from >= 0) return move(from, at > from ? at - 1 : at);
    const name = dataTransfer.getData(FROM_FILE);
    const one = left.find((other) => other.name === name);
    if (one)
      return void take(
        one,
        () => new DOMRect(clientX - 60, clientY - 60, 120, 120),
        at,
      );
    void add(dataTransfer.files);
  }

  return (
    <div className="[overflow-anchor:none]" ref={form}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: The button and each picture's menu do the same. */}
      <div
        className={cn(
          "relative -m-3 rounded-plate p-3 ring-edge transition-colors duration-150",
          (carrying || over) && "bg-inset ring-1 [&_input]:pointer-events-none",
        )}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node)) return;
          setOver(false);
          setSpot(undefined);
        }}
        onDragOver={(event) => {
          const { types } = event.dataTransfer;
          const files = types.includes("Files");
          if (
            !files &&
            !types.includes(FROM_FILE) &&
            !types.includes(IN_GALLERY)
          )
            return;
          event.preventDefault();
          setOver(files);
          if (files) return;
          const next = spotFor(event);
          setSpot((now) =>
            now?.at === next.at && now.x === next.x && now.y === next.y
              ? now
              : next,
          );
        }}
        onDrop={drop}
      >
        {spot?.height ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute z-1 w-0.5 rounded-full bg-accent"
            style={{ height: spot.height, left: spot.x, top: spot.y }}
          />
        ) : null}
        <ul
          className="relative m-0 flex list-none flex-wrap gap-x-3 gap-y-4 p-0 [--high:7.5rem] after:grow-[99] after:content-[''] sm:[--high:13rem]"
          ref={wall}
        >
          {images.map((one, at) => {
            const own = held.find(
              ({ picture }) => picture?.mediaId === one.mediaId,
            );
            const kept = work.media.find(({ id }) => id === one.mediaId);
            return (
              <Tile
                at={at}
                count={images.length}
                height={own?.picture?.height ?? kept?.height}
                key={one.mediaId}
                one={one}
                onChange={(part) => change(at, part)}
                onCarry={setCarrying}
                onMove={(way) => move(at, at + way)}
                onRemove={() => {
                  onChange(
                    { images: images.filter((_, other) => other !== at) },
                    `remove ${one.mediaId}`,
                  );
                  setSaid(`Removed ${one.name || `picture ${at + 1}`}`);
                  focusNear(wall.current, at);
                }}
                src={own ? filePictureUrl(work.id, own) : whole(one.mediaId)}
                width={own?.picture?.width ?? kept?.width}
              />
            );
          })}
          <li className="w-28">
            <AddPictures
              adding={adding}
              button={addTile}
              className="h-(--high) w-full flex-col px-2 text-mute [&_svg]:size-5"
              many
              onFiles={add}
            >
              Add pictures
            </AddPictures>
          </li>
        </ul>
      </div>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      <div ref={tray}>
        {left.length ? (
          <FilePictures
            adding={coming}
            onAdd={(one, tile) =>
              void take(one, () => tile.getBoundingClientRect())
            }
            onCarry={setCarrying}
            onRemoved={(name) => {
              setHeld((now) => now.filter((one) => one.name !== name));
              setSaid("Removed from the file");
            }}
            pictures={left}
          />
        ) : null}
      </div>
    </div>
  );
}

function Tile({
  at,
  count,
  height,
  one,
  onCarry,
  onChange,
  onMove,
  onRemove,
  src,
  width,
}: {
  at: number;
  count: number;
  height?: number;
  one: Picture;
  onCarry: (carrying: boolean) => void;
  onChange: (part: Partial<Picture>) => void;
  onMove: (way: -1 | 1) => void;
  onRemove: () => void;
  src?: string;
  width?: number;
}) {
  const [seen, setSeen] = useState<[number, number]>();
  const shape = shapeOf(width ?? seen?.[0], height ?? seen?.[1]);
  const name = one.name || `picture ${at + 1}`;
  const out = one.omitFromDownloads;
  return (
    <li
      className="group/tile min-w-28"
      data-tile={one.mediaId}
      style={{ flex: `${shape} 0 calc(var(--high) * ${shape})` }}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: The menu moves it too. */}
      <div
        className="relative grid h-(--high) cursor-grab place-items-center overflow-hidden rounded-control bg-fill text-meta text-mute active:cursor-grabbing"
        data-picture={one.mediaId}
        draggable
        onDragEnd={() => onCarry(false)}
        onDragStart={(event) => {
          event.dataTransfer.setData(IN_GALLERY, one.mediaId);
          event.dataTransfer.effectAllowed = "move";
          onCarry(true);
        }}
      >
        {src ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className={cn(
              "absolute inset-0 size-full object-cover object-[50%_25%]",
              out && "opacity-45",
            )}
            draggable={false}
            onLoad={({ currentTarget: { naturalHeight, naturalWidth } }) =>
              setSeen([naturalWidth, naturalHeight])
            }
            src={src}
          />
        ) : (
          "Missing"
        )}
        {out ? (
          <span className="absolute bottom-1.5 left-1.5 rounded-chip bg-media px-1.5 py-1 text-label whitespace-nowrap text-on-media">
            Not in downloads
          </span>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Options for ${name}`}
            className={cn(
              "absolute top-2 right-2 grid size-8 cursor-pointer place-items-center rounded-full bg-media text-on-media opacity-0 transition-opacity duration-120 group-hover/tile:opacity-100 focus-visible:opacity-100 opened:opacity-100 after:absolute after:-inset-2 pointer-coarse:opacity-100",
              focusRing,
            )}
          >
            <Ellipsis aria-hidden="true" className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {count > 1 ? (
              <>
                <DropdownMenuItem
                  closeOnClick={false}
                  disabled={at === 0}
                  onClick={() => onMove(-1)}
                >
                  <ArrowLeft aria-hidden="true" /> Move back
                </DropdownMenuItem>
                <DropdownMenuItem
                  closeOnClick={false}
                  disabled={at === count - 1}
                  onClick={() => onMove(1)}
                >
                  <ArrowRight aria-hidden="true" /> Move forward
                </DropdownMenuItem>
              </>
            ) : null}
            <DropdownMenuItem
              onClick={() =>
                onChange({ omitFromDownloads: out ? undefined : true })
              }
            >
              {out ? (
                <Download aria-hidden="true" />
              ) : (
                <FileX2 aria-hidden="true" />
              )}
              {out ? "Put in downloads" : "Leave out of downloads"}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onRemove}>
              <X aria-hidden="true" /> Remove from the gallery
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Input
        aria-label={`Name of picture ${at + 1}`}
        className="-mx-2 mt-1 h-9 w-[calc(100%+1rem)] rounded-chip bg-transparent px-2"
        onChange={(event) =>
          onChange({ name: event.target.value || undefined })
        }
        placeholder="Add a name"
        value={one.name ?? ""}
      />
    </li>
  );
}
