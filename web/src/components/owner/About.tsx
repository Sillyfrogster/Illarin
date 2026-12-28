"use client";

import { FileUp, ImageUp, PenLine, Trash2 } from "lucide-react";
import { useRef } from "react";
import { GitHubReleases } from "@/components/owner/GitHubReleases";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { TagField } from "@/components/ui/tag-field";
import { FIELD, Group } from "@/components/work-page/controls";
import { usePage } from "@/components/work-page/page-context";
import { cn, focusRing } from "@/lib/cn";
import { FileExtras } from "./FileExtras";
import { BLURB_LIMIT, NAME_LIMIT, TAGS_FIELD } from "./limits";
import { useOwner } from "./owner-context";
import { NOTES } from "./save-part";

const TAG_LIMIT = 32;
const PICTURES = "image/png,image/jpeg,image/webp,image/gif";
const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
  year: "numeric",
});

export function About() {
  const { hasNotes, openEditor, words, work, write } = useOwner();
  const { blurb, isNsfw, name, notes, tags } = words;
  return (
    <>
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4">
        <Cover />
        <div className="grid grid-cols-1 content-start gap-6">
          <Group name="Name">
            <textarea
              aria-label="Name"
              className={cn(FIELD, "field-sizing-content resize-none")}
              maxLength={NAME_LIMIT}
              onChange={(event) =>
                write({ name: event.target.value.replace(/\n/g, " ") })
              }
              rows={1}
              value={name}
            />
          </Group>
          <Group name="Adult content">
            {work.adultByStaff ? (
              <p className="text-ui text-mute">
                Illarin staff marked this as adult, so only they can change it.
              </p>
            ) : (
              <Segmented
                aria-label="Adult content"
                className="w-full [&>[role=radio]]:min-w-0"
                onValueChange={(answer) => write({ isNsfw: answer === "yes" })}
                options={[
                  { value: "no", label: "No" },
                  { value: "yes", label: "Yes" },
                ]}
                value={isNsfw === null ? null : isNsfw ? "yes" : "no"}
              />
            )}
          </Group>
        </div>
      </div>
      <DisplayCover />
      <Group name="Short description">
        <textarea
          aria-label="Short description"
          className={cn(FIELD, "min-h-24 field-sizing-content")}
          maxLength={BLURB_LIMIT}
          onChange={(event) => write({ blurb: event.target.value })}
          placeholder="Shown under the name and in Browse"
          value={blurb}
        />
        {blurb.length > BLURB_LIMIT - 60 ? (
          <p className="text-meta text-mute">
            {BLURB_LIMIT - blurb.length} letters left
          </p>
        ) : null}
      </Group>
      <Group name="Tags">
        <TagField
          aria-label="Tags"
          id={TAGS_FIELD}
          onAdd={(tag) => {
            const same = tags.some(
              (one) => one.toLowerCase() === tag.toLowerCase(),
            );
            if (!same && tags.length < TAG_LIMIT)
              write({ tags: [...tags, tag] });
            return same || tags.length < TAG_LIMIT;
          }}
          onRemove={(index) =>
            write({ tags: tags.filter((_, at) => at !== index) })
          }
          tags={tags}
        />
      </Group>
      {hasNotes ? (
        <Group name="Your notes">
          <Button
            className="justify-self-start"
            onClick={() => openEditor({ parts: [NOTES], title: "notes" })}
          >
            <PenLine aria-hidden="true" />
            {notes.trim() ? "Edit notes" : "Write notes"}
          </Button>
        </Group>
      ) : null}
      <OwnFile />
      {work.type === "extension" && work.lifecycle === "published" ? (
        <GitHubReleases workId={work.id} />
      ) : null}
    </>
  );
}

function PicturePicker({
  label,
  onPick,
  picture,
  saving,
}: {
  label: string;
  onPick: (file: File) => void;
  picture?: string;
  saving: boolean;
}) {
  const { busy } = useOwner();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        aria-label={picture ? `Change the ${label}` : `Add a ${label}`}
        className={cn(
          "relative grid aspect-3/4 w-full cursor-pointer place-items-center overflow-hidden rounded-(--radius-control) bg-fill text-mute hover:text-ink",
          saving && "animate-pulse",
          focusRing,
        )}
        disabled={Boolean(busy)}
        onClick={() => picker.current?.click()}
        type="button"
      >
        {picture ? (
          <>
            <CoverThumb url={picture} />
            <span className="absolute inset-x-0 bottom-0 bg-media py-1.5 text-center text-meta font-medium text-on-media">
              Change
            </span>
          </>
        ) : (
          <ImageUp aria-hidden="true" className="size-5" />
        )}
      </button>
      <input
        accept={PICTURES}
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) onPick(picked);
        }}
        ref={picker}
        type="file"
      />
    </>
  );
}

function CoverThumb({ url }: { url: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img
      alt=""
      className="absolute inset-0 size-full object-cover object-top"
      src={url.replace("_blurred/", "/")}
    />
  );
}

function Cover() {
  const { busy, cover, work } = useOwner();
  return (
    <Group name="Cover">
      <PicturePicker
        label="cover"
        onPick={cover}
        picture={work.media.find((one) => one.isCover)?.thumbUrl}
        saving={busy === "cover"}
      />
    </Group>
  );
}

function DisplayCover() {
  const { busy, displayCover, work } = useOwner();
  const { view } = usePage();
  const now = work.displayCover;
  const months = view.supportedMonths;
  if (!months && !now) return null;
  return (
    <Group
      name={
        <span className="flex items-center gap-1.5">
          {months ? <SupportButterfly className="w-5" months={months} /> : null}
          Display cover
        </span>
      }
    >
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4">
        {months ? (
          <div>
            <PicturePicker
              label="display cover"
              onPick={displayCover}
              picture={now?.thumbUrl}
              saving={busy === "display"}
            />
          </div>
        ) : now ? (
          <div className="relative aspect-3/4 overflow-hidden rounded-(--radius-control) opacity-50">
            <CoverThumb url={now.thumbUrl} />
          </div>
        ) : null}
        <div className="grid content-start justify-items-start gap-3">
          <p className="text-ui text-mute">
            {months
              ? "Replaces the cover on Illarin, but not in files or links. A GIF can move, up to 10 MB."
              : "Visitors see the cover while you aren’t supporting Illarin. This one is kept until you do."}
          </p>
          {now ? (
            <Button
              disabled={Boolean(busy)}
              onClick={() => displayCover(null)}
              variant="ghost"
            >
              <Trash2 aria-hidden="true" /> Remove
            </Button>
          ) : null}
        </div>
      </div>
    </Group>
  );
}

function OwnFile() {
  const { file, work } = useOwner();
  const picker = useRef<HTMLInputElement>(null);
  const { original } = work;
  const waiting = file.operation?.status === "preview";
  return (
    <Group name="File">
      {original ? (
        <p className="text-ui text-mute">
          {original.label}, added {DAY.format(new Date(original.arrivedAt))}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {waiting ? (
          <Button onClick={file.review} variant="primary">
            Review the file you added
          </Button>
        ) : null}
        <Button onClick={() => picker.current?.click()}>
          <FileUp aria-hidden="true" />
          {original ? "Replace file" : "Add a file"}
        </Button>
      </div>
      <input
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) file.take(picked);
        }}
        ref={picker}
        type="file"
      />
      <FileExtras />
    </Group>
  );
}
