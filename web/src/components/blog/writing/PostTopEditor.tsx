"use client";

import { Check, ImagePlus, Trash2 } from "lucide-react";
import { type DragEvent, type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { type Focus, shownFocus } from "@/lib/cover-focus";
import { titleClasses } from "../post-title";
import { Growing } from "./Growing";
import type { Writing } from "./use-draft";

const PICTURES = "image/png,image/jpeg,image/webp,image/gif";
const LONGEST = 300;

export const focusOn = (id: string) => {
  const field =
    id === "post-words"
      ? document.querySelector<HTMLElement>("#post-words .cm-content")
      : document.getElementById(id);
  field?.focus();
  if (id === "post-picture-alt") field?.click();
  field?.scrollIntoView({ block: "center" });
};

export function PostTopEditor({
  writer,
  writing: { change, draft, media, upload },
}: {
  writer: ReactNode;
  writing: Writing;
}) {
  const chooser = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState(false);
  const [focus, setFocus] = useState<Focus>();
  if (!draft) return null;
  const { header } = draft;
  const picture = header && media.find((one) => one.id === header.mediaId);

  async function add(file?: File) {
    if (!file?.type.startsWith("image/")) return;
    setAdding(true);
    try {
      const added = await upload("header", file);
      change({
        header: {
          alt: "",
          caption: header?.caption ?? "",
          mediaId: added.id,
        },
      });
    } catch (error) {
      toast.error((error as Error).message);
    }
    setAdding(false);
  }

  const drop = {
    onDragLeave: () => setOver(false),
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setOver(true);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      void add(event.dataTransfer.files[0]);
    },
  };

  const remove = () => change({ header: null });
  const choose = () => chooser.current?.click();
  return (
    <header
      className={cn(
        "rounded-card",
        over && "ring-2 ring-accent ring-offset-8 ring-offset-field",
      )}
      {...drop}
    >
      {picture && header ? (
        <div className="post-picture post-wide">
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img
            alt=""
            height={picture.height}
            onLoad={(event) => setFocus(shownFocus(event.currentTarget))}
            src={picture.url}
            style={{
              objectPosition: focus ? `${focus.x}% ${focus.y}%` : undefined,
            }}
            width={picture.width}
          />
          <div className="post-notch">{writer}</div>
          <div className="post-notch post-notch-top flex items-center gap-1">
            <PictureWords
              alt={header.alt}
              caption={header.caption}
              onChange={(words) => change({ header: { ...header, ...words } })}
            />
            <Button
              loading={adding}
              onClick={choose}
              size="compact"
              variant="ghost"
            >
              Change
            </Button>
            <Button
              aria-label="Remove the picture"
              onClick={remove}
              size="icon-compact"
              variant="ghost"
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4 pt-6 md:pt-10">
          {writer}
          <Button loading={adding} onClick={choose}>
            {adding ? null : <ImagePlus aria-hidden="true" />}
            {adding ? "Adding the picture" : "Add a picture"}
          </Button>
        </div>
      )}
      <input
        accept={PICTURES}
        hidden
        onChange={(event) => {
          void add(event.target.files?.[0]);
          event.target.value = "";
        }}
        ref={chooser}
        type="file"
      />
      <div className="post-columns mt-5 md:mt-6">
        <h1>
          <Growing
            className={titleClasses(draft.title)}
            id="post-title"
            label="Title"
            maxLength={160}
            onChange={(title) => change({ title })}
            onEnter={() => focusOn("post-summary")}
            placeholder="Title"
            value={draft.title}
          />
        </h1>
        <div className="grid content-start gap-4 lg:pt-2.5">
          <Growing
            className="text-lede leading-relaxed text-pretty text-ink/80"
            id="post-summary"
            label="Short description"
            maxLength={320}
            onChange={(summary) => change({ summary })}
            onEnter={() => focusOn("post-words")}
            placeholder="A short description, shown here and in the list"
            value={draft.summary}
          />
          {picture && header?.caption ? (
            <p className="text-meta text-mute">{header.caption}</p>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function PictureWords({
  alt,
  caption,
  onChange,
}: {
  alt: string;
  caption: string;
  onChange: (words: { alt?: string; caption?: string }) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button id="post-picture-alt" size="compact" variant="ghost">
          {alt.trim() ? <Check aria-hidden="true" /> : null}
          {alt.trim() ? "Described" : "Describe it"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid gap-4">
        <Field
          hint="Read aloud to people who can’t see it."
          label="What the picture shows"
        >
          <Input
            maxLength={LONGEST}
            onChange={(event) => onChange({ alt: event.target.value })}
            value={alt}
          />
        </Field>
        <Field
          hint="Shown under the short description. You can leave it empty."
          label="Caption"
        >
          <Input
            maxLength={LONGEST}
            onChange={(event) => onChange({ caption: event.target.value })}
            value={caption}
          />
        </Field>
      </PopoverContent>
    </Popover>
  );
}
