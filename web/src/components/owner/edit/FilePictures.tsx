"use client";

import { ImageOff, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { useOwner } from "@/components/owner/owner-context";
import { RemoveFromFile } from "@/components/owner/RemoveFromFile";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { filePictureUrl, type PreservedData } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { shapeOf, tileButton, useSliding } from "./use-landing";

export const FROM_FILE = "application/x-illarin-file-picture";
const FIRST = 24;

export function FilePictures({
  adding,
  onAdd,
  onCarry,
  onRemoved,
  pictures,
}: {
  adding: string[];
  onAdd: (one: PreservedData, tile: HTMLElement) => void;
  onCarry: (carrying: boolean) => void;
  onRemoved: (name: string) => void;
  pictures: PreservedData[];
}) {
  const [all, setAll] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [asking, setAsking] = useState<PreservedData>();
  const list = useRef<HTMLUListElement>(null);
  const asked = useRef(0);
  const shown = all ? pictures : pictures.slice(0, FIRST);
  useSliding(list, shown.map((one) => one.name).join("\n"));
  return (
    <section aria-labelledby="file-pictures" className="mt-14">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h3 className="text-name-s font-semibold" id="file-pictures">
            Not in the gallery
          </h3>
          <p className="mt-1 text-ui text-mute">
            {removing ? (
              "Pick what to remove from the file."
            ) : (
              <>
                These came with your file.{" "}
                <span className="pointer-coarse:hidden">
                  Click one to add it.
                </span>
                <span className="hidden pointer-coarse:inline">
                  Tap one to add it.
                </span>
              </>
            )}
          </p>
        </div>
        <Button
          className="-mr-3"
          onClick={() => setRemoving(!removing)}
          variant="ghost"
        >
          {removing ? "Done" : "Remove"}
        </Button>
      </div>
      <ul
        className="relative m-0 mt-4 flex list-none flex-wrap gap-2 p-0 [--high:5.5rem] after:grow-[99] after:content-[''] sm:[--high:7rem]"
        ref={list}
      >
        {shown.map((one, at) => (
          <Tile
            adding={adding.includes(one.picture?.digest ?? "")}
            key={one.name}
            one={one}
            onCarry={onCarry}
            onPick={(tile) => {
              if (!removing) return onAdd(one, tile);
              asked.current = at;
              setAsking(one);
            }}
            removing={removing}
          />
        ))}
      </ul>
      {shown.length < pictures.length ? (
        <Button className="mt-5" onClick={() => setAll(true)}>
          Show all {pictures.length}
        </Button>
      ) : null}
      <RemoveFromFile
        asking={asking}
        nextFocus={() => tileButton(list.current, asked.current)}
        onClose={() => setAsking(undefined)}
        onRemoved={onRemoved}
      />
    </section>
  );
}

function Tile({
  adding,
  onCarry,
  onPick,
  one,
  removing,
}: {
  adding: boolean;
  onCarry: (carrying: boolean) => void;
  onPick: (tile: HTMLElement) => void;
  one: PreservedData;
  removing: boolean;
}) {
  const { work } = useOwner();
  const [state, setState] = useState<"coming" | "here" | "broken">("coming");
  const shape = shapeOf(one.picture?.width, one.picture?.height);
  const broken = state === "broken";
  const idle = adding || (broken && !removing);
  return (
    <li
      className="motion-safe:animate-fade"
      data-tile={one.name}
      style={{ flex: `${shape} 0 calc(var(--high) * ${shape})` }}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: The button inside answers the keyboard. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Firefox can't drag a button. */}
      <div
        className={cn(
          "group/tile relative grid h-(--high) place-items-center overflow-hidden rounded-control bg-fill text-mute",
          !idle && "cursor-pointer",
        )}
        draggable={!idle && !removing}
        onClick={(event) => idle || onPick(event.currentTarget)}
        onDragEnd={() => onCarry(false)}
        onDragStart={(event) => {
          event.dataTransfer.setData(FROM_FILE, one.name);
          event.dataTransfer.effectAllowed = "copy";
          onCarry(true);
        }}
        title={one.label}
      >
        {broken ? (
          <span className="grid justify-items-center gap-1 px-1 text-center text-label">
            <ImageOff aria-hidden="true" className="size-4" /> Doesn’t open
            <span className="sr-only">: {one.label}</span>
          </span>
        ) : (
          // biome-ignore lint/performance/noImgElement: The API already sizes this picture.
          <img
            alt=""
            className={cn(
              "absolute inset-0 size-full object-cover object-[50%_25%] transition-opacity duration-240",
              state === "coming" && "opacity-0",
            )}
            draggable={false}
            loading="lazy"
            onError={() => setState("broken")}
            onLoad={() => setState("here")}
            src={filePictureUrl(work.id, one)}
          />
        )}
        {idle && !adding ? null : (
          <button
            aria-label={
              removing
                ? `Remove ${one.label} from the file`
                : `Add ${one.label} to the gallery`
            }
            className={cn(
              "pointer-events-none absolute inset-0 grid rounded-control text-over transition-opacity duration-120 focus-visible:opacity-100",
              removing
                ? "place-items-start justify-items-end p-1.5"
                : "place-items-center bg-scrim",
              adding || removing
                ? "opacity-100"
                : "opacity-0 pointer-fine:group-hover/tile:opacity-100",
              focusRing,
              "focus-visible:ring-inset",
            )}
            aria-disabled={adding}
            type="button"
          >
            {adding ? (
              <Spinner />
            ) : removing ? (
              <span className="grid size-6 place-items-center rounded-full bg-media text-on-media">
                <X aria-hidden="true" className="size-3.5" />
              </span>
            ) : (
              <Plus aria-hidden="true" className="size-6" />
            )}
          </button>
        )}
      </div>
    </li>
  );
}
