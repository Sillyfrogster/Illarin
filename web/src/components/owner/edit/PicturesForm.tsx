"use client";

import { X } from "lucide-react";
import { type DragEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/ui/sortable";
import { Switch } from "@/components/ui/switch";
import type { ImageSetContent } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { movedTo } from "@/lib/item-list";
import type { PartFormProps } from "./PartForm";
import { AddPictures, usePictures } from "./use-pictures";

// an app finds an expression by its name, and its file is usually named after it
export function PicturesForm({
  content: { images },
  downloads,
  onChange,
  role,
}: PartFormProps<ImageSetContent> & {
  downloads: boolean;
  role: "expression" | "gallery";
}) {
  const { add, adding, thumb } = usePictures(role, (ids, names) =>
    onChange(
      {
        images: [
          ...images,
          ...ids.map((mediaId, at) => ({
            mediaId,
            name: role === "expression" ? names[at] : undefined,
          })),
        ],
      },
      "add",
    ),
  );
  const [over, setOver] = useState(false);
  const ids = images.map((one) => one.mediaId);
  const change = (at: number, part: Partial<(typeof images)[number]>) =>
    onChange(
      {
        images: images.map((one, other) =>
          other === at ? { ...one, ...part } : one,
        ),
      },
      `${ids[at]} ${Object.keys(part)}`,
    );
  const drag = (on: boolean) => (event: DragEvent) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setOver(on);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Files can also be picked with the button below.
    <div
      className={cn(
        "-m-4 max-w-[38rem] rounded-(--radius-card) p-4",
        over && "bg-fill",
      )}
      onDragLeave={drag(false)}
      onDragOver={drag(true)}
      onDrop={(event) => {
        drag(false)(event);
        void add(event.dataTransfer.files);
      }}
    >
      <Sortable
        ids={ids}
        labels={(id) =>
          images.find((one) => one.mediaId === id)?.name ||
          `Picture ${ids.indexOf(String(id)) + 1}`
        }
        onMove={(from, to) =>
          onChange({ images: movedTo(images, from, to) }, "move")
        }
      >
        <ol className="m-0 grid list-none gap-4 p-0">
          {images.map((one, at) => {
            const name = one.name || `Picture ${at + 1}`;
            const src = thumb(one.mediaId);
            return (
              <SortableItem
                className="flex items-center gap-4"
                id={one.mediaId}
                key={one.mediaId}
              >
                <span className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-(--radius-control) bg-media text-meta text-on-media">
                  {src ? (
                    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                    <img
                      alt=""
                      className="size-full object-cover object-[50%_25%]"
                      src={src}
                    />
                  ) : (
                    "Missing"
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <Input
                    aria-label={`Name of picture ${at + 1}`}
                    onChange={(event) =>
                      change(at, { name: event.target.value || undefined })
                    }
                    placeholder={
                      role === "expression"
                        ? "Name, such as happy"
                        : "Name (optional)"
                    }
                    value={one.name ?? ""}
                  />
                  <div className="mt-1 flex items-center">
                    {downloads ? (
                      <Switch
                        checked={!one.omitFromDownloads}
                        label="In the download"
                        onCheckedChange={(on) =>
                          change(at, {
                            omitFromDownloads: on ? undefined : true,
                          })
                        }
                      />
                    ) : null}
                    <div className="ml-auto flex">
                      {images.length > 1 ? (
                        <SortableItemHandle label={`Move ${name}`} />
                      ) : null}
                      <Button
                        aria-label={`Remove ${name}`}
                        onClick={() =>
                          onChange(
                            {
                              images: images.filter((_, other) => other !== at),
                            },
                            `remove ${one.mediaId}`,
                          )
                        }
                        size="icon"
                        variant="ghost"
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </div>
              </SortableItem>
            );
          })}
        </ol>
      </Sortable>
      <div className={images.length ? "mt-6" : undefined}>
        <AddPictures adding={adding} many onFiles={add}>
          Add pictures
        </AddPictures>
      </div>
    </div>
  );
}
